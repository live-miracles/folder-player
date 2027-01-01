import {
  app,
  BrowserWindow,
  ipcMain,
  nativeImage,
  dialog,
  screen,
  shell,
  type Rectangle,
} from "electron";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

import { createPreset, saveFolderConfig } from "./folder-jobs.js";
import { isBlackThumbnail } from "./black-frame.js";
import {
  FILE_TYPES,
  getFileTypeAsync,
  getFolderPreviewImages,
} from "./file-manager.js";
import {
  folderExists,
  getNestedPlaylistAlerts,
  listSubfolders,
} from "./config-api.js";
import { readEventOverview, readFolderView } from "./folder-reads.js";
import {
  createThumbnailCache,
  type ThumbnailCache,
} from "./thumbnail-cache.js";
import { startThumbnailHelper } from "./thumbnail-helper-process.js";
import {
  createThumbnailMaker,
  type ThumbnailMaker,
} from "./thumbnail-maker.js";
import type { ItemOptions } from "./config-file.js";
import {
  findSavedDisplay,
  placeWindow,
  readWindowState,
  toSavedDisplay,
  writeWindowState,
} from "./window-state.js";

import updater from "electron-updater";
const { autoUpdater } = updater;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow;

// Opening a folder-player.vfp file starts the app (or reaches the running one) with the file as an
// argument. In dev the arguments also hold `.` and Electron's own, so look for the extension.
function findLaunchFolder(
  argv: string[],
  workingDirectory = process.cwd(),
): string | null {
  for (const arg of argv) {
    if (!arg.toLowerCase().endsWith(".vfp")) continue;
    const filePath = path.resolve(workingDirectory, arg);
    try {
      if (fs.statSync(filePath).isFile()) return path.dirname(filePath);
    } catch {
      // not a file we can open: try the next argument
    }
  }
  return null;
}

// The folder the first launch was asked to open, until the page asks for it
let launchFolder = findLaunchFolder(process.argv);

const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) app.quit();

app.on("second-instance", (_event, argv, workingDirectory) => {
  const folder = findLaunchFolder(argv, workingDirectory);

  if (!mainWindow) {
    if (folder) launchFolder = folder;
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();

  if (!folder) return;
  // A page that is still loading asks for the folder itself when it starts
  if (mainWindow.webContents.isLoading()) launchFolder = folder;
  else mainWindow.webContents.send("open-folder", folder);
});

// Keep in step with THUMBNAIL_WIDTH in ui/video-frame.ts (the projects compile separately)
const THUMBNAIL_SIZE = 480;
let thumbnailCache: ThumbnailCache | undefined;

// Node does file work on 4 threads by default. A few stats on a slow share, waiting for
// the network, would hold all four and stall every other read (the sidebar's folder
// listing included), so give the pool room. It starts on the first file call, after this.
process.env.UV_THREADPOOL_SIZE ??= "16";

// Windows makes a thumbnail on the calling thread, and for a video on a network share that
// can take minutes, so it is done in helper processes, two at a time. That also leaves the
// share room for everything else.
const THUMBNAILS_AT_ONCE = 2;
const THUMBNAIL_TIMEOUT_MS = 3 * 60 * 1000;
let thumbnailMaker: ThumbnailMaker | undefined;

function getThumbnailMaker(): ThumbnailMaker {
  thumbnailMaker ??= createThumbnailMaker({
    helpers: THUMBNAILS_AT_ONCE,
    timeoutMs: THUMBNAIL_TIMEOUT_MS,
    start: () => startThumbnailHelper(app.isPackaged ? null : app.getAppPath()),
  });
  return thumbnailMaker;
}

// Made on first use, once the app is ready and its data folder is known
function getThumbnailCache(): ThumbnailCache {
  thumbnailCache ??= createThumbnailCache({
    dir: path.join(app.getPath("userData"), "thumbnails"),
    now: Date.now,
    makeThumbnail: (originalPath) =>
      getThumbnailMaker().make(originalPath, THUMBNAIL_SIZE),
    isBlackFrame: (originalPath, image) =>
      isBlackThumbnail(originalPath, () =>
        nativeImage
          .createFromBuffer(image)
          .resize({ width: 32, quality: "good" })
          .toBitmap(),
      ),
  });
  return thumbnailCache;
}

app.on("before-quit", () => {
  thumbnailCache?.flush();
  thumbnailMaker?.stop();
});

function getWindowStatePath(): string {
  return path.join(app.getPath("userData"), "window-state.json");
}

// Reopens the window on the display it was last on (or the main display if that one is
// gone), in the same spot and size, and maximized if it was.
function getRestoredWindowState(): {
  bounds?: Rectangle;
  isMaximized: boolean;
} {
  const saved = readWindowState(getWindowStatePath());
  if (!saved) return { isMaximized: false };

  const display =
    findSavedDisplay(saved.display, screen.getAllDisplays()) ??
    screen.getPrimaryDisplay();
  return {
    bounds: placeWindow(saved, display),
    isMaximized: saved.isMaximized,
  };
}

function trackWindowState(win: BrowserWindow): void {
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  // Tracked from events because a minimized window no longer reports itself maximized.
  let maximized = win.isMaximized();

  const save = (): void => {
    clearTimeout(saveTimer);
    const bounds = win.getNormalBounds();
    writeWindowState(getWindowStatePath(), {
      bounds,
      display: toSavedDisplay(screen.getDisplayMatching(bounds)),
      isMaximized: maximized,
    });
  };
  const saveSoon = (): void => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 500);
  };

  win.on("move", saveSoon);
  win.on("resize", saveSoon);
  win.on("maximize", () => {
    maximized = true;
    saveSoon();
  });
  win.on("unmaximize", () => {
    maximized = false;
    saveSoon();
  });
  win.on("close", save);
}

function createWindow(): void {
  console.log(__dirname, path.join(__dirname, "preload.js"));
  const restored = getRestoredWindowState();
  mainWindow = new BrowserWindow({
    title: `vMix Folder Player ${app.getVersion()}`,
    width: 1200,
    height: 800,
    // Room for the sidebar next to the editor's buttons
    minWidth: 800,
    minHeight: 500,
    ...restored.bounds,
    show: false,
    icon: path.join(__dirname, "../ui/icon-256.ico"),
    backgroundColor: "#08090a",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
    },
  });
  mainWindow.setMenuBarVisibility(false);

  trackWindowState(mainWindow);
  // Created hidden at the restored position so it appears there directly.
  if (restored.isMaximized) mainWindow.maximize();
  mainWindow.show();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  void mainWindow.loadFile(path.join(__dirname, "../ui/index.html"));

  setupZoom(mainWindow);
}

void app.whenReady().then(() => {
  if (!hasInstanceLock) return;

  createWindow();
  // Once the page has loaded, so the sweep never delays the window or the first folder
  mainWindow.webContents.once("did-finish-load", () => {
    void getThumbnailCache()
      .sweep()
      .catch((error: unknown) =>
        console.warn("Could not sweep the thumbnail cache:", error),
      );
  });

  autoUpdater.autoDownload = false;
  void autoUpdater.checkForUpdates();

  autoUpdater.on("update-available", (info) => {
    mainWindow.webContents.send("update-available", info.version);
  });

  autoUpdater.on("download-progress", (p) => {
    mainWindow.webContents.send("update-progress", p.percent);
  });

  autoUpdater.on("update-downloaded", () => {
    mainWindow.webContents.send("update-ready");
  });
});

ipcMain.on("download-update", () => void autoUpdater.downloadUpdate());
ipcMain.on("install-update", () => autoUpdater.quitAndInstall());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// ===== Frontend API =====

ipcMain.handle("select-play-folder", async (_, currentFolder?: string) => {
  const options: Electron.OpenDialogOptions = { properties: ["openDirectory"] };

  // If a network path is unavailable, fall back to the system default folder. The check
  // gives up after a few seconds instead of leaving the window frozen.
  if (currentFolder && (await folderExists(currentFolder))) {
    options.defaultPath = currentFolder;
  }

  const result = await dialog.showOpenDialog(mainWindow, options);
  return result.canceled ? null : (result.filePaths[0] ?? null);
});

ipcMain.handle("get-launch-folder", () => {
  const folder = launchFolder;
  launchFolder = null;
  return folder;
});

ipcMain.handle(
  "create-preset",
  (_, { folderPath, enableBus, collapse, customParentFolder }) => {
    return createPreset(folderPath, enableBus, collapse, customParentFolder, {
      trash: (filePath) => shell.trashItem(filePath),
    });
  },
);

// Opens a video, audio or PowerPoint file in the PC's default app. Only those types are
// opened, so the page can't launch an arbitrary file.
ipcMain.handle("play-media-file", async (_, filePath: string) => {
  let type: string | null = null;
  try {
    type = await getFileTypeAsync(filePath);
  } catch {
    return false;
  }
  const openable = [FILE_TYPES.VIDEO, FILE_TYPES.AUDIO, FILE_TYPES.POWERPOINT];
  if (!type || !openable.includes(type)) return false;
  return (await shell.openPath(filePath)) === "";
});
ipcMain.handle("show-folder", async (_, folderPath: string) => {
  if (!(await folderExists(folderPath))) return false;
  return (await shell.openPath(folderPath)) === "";
});
// Opens a preset in vMix, the default app for .vmix files where vMix is installed. Only a .vmix
// file is opened or shown, so the page can't launch an arbitrary file.
ipcMain.handle("open-preset", async (_, presetFile: string) => {
  if (!(await isPresetFile(presetFile))) return false;
  return (await shell.openPath(presetFile)) === "";
});
ipcMain.handle("show-preset", async (_, presetFile: string) => {
  if (!(await isPresetFile(presetFile))) return false;
  shell.showItemInFolder(presetFile);
  return true;
});
async function isPresetFile(filePath: string) {
  if (path.extname(filePath).toLowerCase() !== ".vmix") return false;
  return fs.promises.stat(filePath).then(
    (stat) => stat.isFile(),
    () => false,
  );
}
ipcMain.handle("get-folder-preview-images", async (_, folderPath) =>
  getFolderPreviewImages(folderPath),
);
ipcMain.handle("get-cached-thumbnails", (_, paths: string[]) => {
  const cache = getThumbnailCache();
  const hits: Record<string, ReturnType<ThumbnailCache["lookup"]>> = {};
  for (const originalPath of paths) {
    const hit = cache.lookup(originalPath);
    if (hit) hits[originalPath] = hit;
  }
  return hits;
});
ipcMain.handle("refresh-thumbnail", (_, originalPath: string) =>
  getThumbnailCache().refresh(originalPath),
);
ipcMain.handle("store-thumbnail", (_, originalPath: string, frame: string) =>
  getThumbnailCache().store(
    originalPath,
    Buffer.from(frame.slice(frame.indexOf(",") + 1), "base64"),
  ),
);
ipcMain.handle("get-folder-state", (_, folderPath: string) =>
  readFolderView(folderPath),
);
// Only the newest overview is shown, so an older one still being read is stopped
let overviewRead: AbortController | null = null;
ipcMain.handle("get-event-overview", (_, folderPath: string) => {
  overviewRead?.abort();
  overviewRead = new AbortController();
  return readEventOverview(folderPath, overviewRead.signal);
});
ipcMain.handle("get-nested-playlist-alerts", (_, folderPath: string) =>
  getNestedPlaylistAlerts(folderPath),
);
ipcMain.handle("list-subfolders", (_, folderPath: string) =>
  listSubfolders(folderPath),
);
ipcMain.handle("folder-exists", (_, folderPath: string) =>
  folderExists(folderPath),
);
ipcMain.handle(
  "save-folder-config",
  (
    _,
    {
      folderPath,
      config,
    }: { folderPath: string; config: [string, ItemOptions][] },
  ) => saveFolderConfig(folderPath, config),
);

// ===== Zooming =====

export function setupZoom(win: BrowserWindow) {
  const zoom = (delta: number) => {
    const wc = win.webContents;
    let z = wc.getZoomFactor();

    z = Math.round(Math.max(0.3, Math.min(3, z + delta)) * 10) / 10;
    wc.setZoomFactor(z);

    win.webContents.send("zoom-changed", z);
  };

  const setZoom = (z: number) => {
    win.webContents.setZoomFactor(z);
    win.webContents.send("zoom-changed", z);
  };

  ipcMain.on("zoom-in", () => zoom(0.1));
  ipcMain.on("zoom-out", () => zoom(-0.1));
  ipcMain.on("zoom-reset", () => setZoom(1));
}
