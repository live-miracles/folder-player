import { app, BrowserWindow, ipcMain, dialog, screen, shell, type Rectangle } from 'electron';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { createPresetFileRecursively } from './preset-generator.js';
import { getFolderPreviewImages } from './file-manager.js';
import { folderExists, getFolderView, listSubfolders } from './config-api.js';
import { writeConfig, type ItemOptions } from './config-file.js';
import {
    findSavedDisplay,
    placeWindow,
    readWindowState,
    toSavedDisplay,
    writeWindowState,
} from './window-state.js';

import updater from 'electron-updater';
const { autoUpdater } = updater;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow;

// Opening a folder-player.vfp file starts the app (or reaches the running one) with the file as an
// argument. In dev the arguments also hold `.` and Electron's own, so look for the extension.
function findLaunchFolder(argv: string[], workingDirectory = process.cwd()): string | null {
    for (const arg of argv) {
        if (!arg.toLowerCase().endsWith('.vfp')) continue;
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

app.on('second-instance', (_event, argv, workingDirectory) => {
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
    else mainWindow.webContents.send('open-folder', folder);
});

function getWindowStatePath(): string {
    return path.join(app.getPath('userData'), 'window-state.json');
}

// Reopens the window on the display it was last on (or the main display if that one is
// gone), in the same spot and size, and maximized if it was.
function getRestoredWindowState(): { bounds?: Rectangle; isMaximized: boolean } {
    const saved = readWindowState(getWindowStatePath());
    if (!saved) return { isMaximized: false };

    const display =
        findSavedDisplay(saved.display, screen.getAllDisplays()) ?? screen.getPrimaryDisplay();
    return { bounds: placeWindow(saved, display), isMaximized: saved.isMaximized };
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

    win.on('move', saveSoon);
    win.on('resize', saveSoon);
    win.on('maximize', () => {
        maximized = true;
        saveSoon();
    });
    win.on('unmaximize', () => {
        maximized = false;
        saveSoon();
    });
    win.on('close', save);
}

function createWindow(): void {
    console.log(__dirname, path.join(__dirname, 'preload.js'));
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
        icon: path.join(__dirname, '../ui/icon-256.ico'),
        backgroundColor: '#08090a',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
        },
    });
    mainWindow.setMenuBarVisibility(false);

    trackWindowState(mainWindow);
    // Created hidden at the restored position so it appears there directly.
    if (restored.isMaximized) mainWindow.maximize();
    mainWindow.show();

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        shell.openExternal(url);
        return { action: 'deny' };
    });

    mainWindow.loadFile(path.join(__dirname, '../ui/index.html'));

    setupZoom(mainWindow);
}

app.whenReady().then(() => {
    if (!hasInstanceLock) return;

    createWindow();

    autoUpdater.autoDownload = false;
    autoUpdater.checkForUpdates();

    autoUpdater.on('update-available', (info) => {
        mainWindow.webContents.send('update-available', info.version);
    });

    autoUpdater.on('download-progress', (p) => {
        mainWindow.webContents.send('update-progress', p.percent);
    });

    autoUpdater.on('update-downloaded', () => {
        mainWindow.webContents.send('update-ready');
    });
});

ipcMain.on('download-update', () => autoUpdater.downloadUpdate());
ipcMain.on('install-update', () => autoUpdater.quitAndInstall());

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// ===== Frontend API =====

ipcMain.handle('select-play-folder', async (_, currentFolder?: string) => {
    const options: Electron.OpenDialogOptions = { properties: ['openDirectory'] };

    try {
        if (
            currentFolder &&
            fs.existsSync(currentFolder) &&
            fs.statSync(currentFolder).isDirectory()
        ) {
            options.defaultPath = currentFolder;
        }
    } catch {
        // If a network path is unavailable, fall back to the system default folder.
    }

    const result = dialog.showOpenDialogSync(mainWindow, options);
    return result?.[0] ?? null;
});

ipcMain.handle('get-launch-folder', () => {
    const folder = launchFolder;
    launchFolder = null;
    return folder;
});

ipcMain.handle('create-preset', (_, { folderPath, enableBus, collapse, customParentFolder }) => {
    return createPresetFileRecursively(folderPath, enableBus, collapse, customParentFolder, {
        trash: (filePath) => shell.trashItem(filePath),
    });
});

ipcMain.handle('get-folder-preview-images', async (_, folderPath) =>
    getFolderPreviewImages(folderPath),
);
ipcMain.handle('get-folder-state', async (_, folderPath) => getFolderView(folderPath));
ipcMain.handle('list-subfolders', (_, folderPath: string) => listSubfolders(folderPath));
ipcMain.handle('folder-exists', (_, folderPath: string) => folderExists(folderPath));
ipcMain.handle(
    'save-folder-config',
    async (_, { folderPath, config }: { folderPath: string; config: [string, ItemOptions][] }) =>
        writeConfig(folderPath, new Map(config)),
);

// ===== Zooming =====

export function setupZoom(win: BrowserWindow) {
    const zoom = (delta: number) => {
        const wc = win.webContents;
        let z = wc.getZoomFactor();

        z = Math.round(Math.max(0.3, Math.min(3, z + delta)) * 10) / 10;
        wc.setZoomFactor(z);

        win.webContents.send('zoom-changed', z);
    };

    const setZoom = (z: number) => {
        win.webContents.setZoomFactor(z);
        win.webContents.send('zoom-changed', z);
    };

    ipcMain.on('zoom-in', () => zoom(0.1));
    ipcMain.on('zoom-out', () => zoom(-0.1));
    ipcMain.on('zoom-reset', () => setZoom(1));
}
