import { contextBridge, ipcRenderer } from "electron";

// Keep in step with FolderPlayerApi in ui/types.ts
contextBridge.exposeInMainWorld("api", {
  onUpdateAvailable: (cb: (version: string) => void) =>
    ipcRenderer.on("update-available", (_, version) => cb(version)),
  onUpdateProgress: (cb: (progress: number) => void) =>
    ipcRenderer.on("update-progress", (_, p) => cb(p)),
  onUpdateReady: (cb: () => void) => ipcRenderer.on("update-ready", cb),
  downloadUpdate: () => ipcRenderer.send("download-update"),
  installUpdate: () => ipcRenderer.send("install-update"),

  selectPlayFolder: (currentFolder?: string) =>
    ipcRenderer.invoke("select-play-folder", currentFolder),
  createPreset: (
    folderPath: string,
    enableBus: string,
    collapse: boolean,
    customParentFolder: string,
  ) =>
    ipcRenderer.invoke("create-preset", {
      folderPath,
      enableBus,
      collapse,
      customParentFolder,
    }),
  getLaunchFolder: () => ipcRenderer.invoke("get-launch-folder"),
  onOpenFolder: (cb: (folder: string) => void) =>
    ipcRenderer.on("open-folder", (_, folder) => cb(folder)),
  getFolderPreviewImages: (folderPath: string) =>
    ipcRenderer.invoke("get-folder-preview-images", folderPath),
  getCachedThumbnails: (paths: string[]) =>
    ipcRenderer.invoke("get-cached-thumbnails", paths),
  refreshThumbnail: (path: string) =>
    ipcRenderer.invoke("refresh-thumbnail", path),
  storeThumbnail: (path: string, frame: string) =>
    ipcRenderer.invoke("store-thumbnail", path, frame),
  getFolderState: (folderPath: string) =>
    ipcRenderer.invoke("get-folder-state", folderPath),
  getEventOverview: (folderPath: string) =>
    ipcRenderer.invoke("get-event-overview", folderPath),
  openPreset: (presetFile: string) =>
    ipcRenderer.invoke("open-preset", presetFile),
  showPreset: (presetFile: string) =>
    ipcRenderer.invoke("show-preset", presetFile),
  getNestedPlaylistAlerts: (folderPath: string) =>
    ipcRenderer.invoke("get-nested-playlist-alerts", folderPath),
  listSubfolders: (folderPath: string) =>
    ipcRenderer.invoke("list-subfolders", folderPath),
  playMediaFile: (filePath: string) =>
    ipcRenderer.invoke("play-media-file", filePath),
  showFolder: (folderPath: string) =>
    ipcRenderer.invoke("show-folder", folderPath),
  folderExists: (folderPath: string) =>
    ipcRenderer.invoke("folder-exists", folderPath),
  saveFolderConfig: (data: {
    folderPath: string;
    config: [string, unknown][];
  }) => ipcRenderer.invoke("save-folder-config", data),
  zoomIn: () => ipcRenderer.send("zoom-in"),
  zoomOut: () => ipcRenderer.send("zoom-out"),
  zoomReset: () => ipcRenderer.send("zoom-reset"),
  onChange: (cb: (z: number) => void) =>
    ipcRenderer.on("zoom-changed", (_, z) => cb(z)),
});
