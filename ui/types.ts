export type Alert = {
  key: string; // '' for alerts about the whole folder
  type: string;
  msg: string;
  files?: string[];
};

// The parts of PlaylistItem (backend/playlist.ts) the config page uses
export type PlaylistItem = {
  key: string;
  files: { path: string; type: string; id: string }[]; // main file first, then its overlay
  overlay: { id: string } | null;
  cameraOnTop: boolean; // where Cam sits when the camera option is on
};

// Mirrors ItemOptions in backend/config-file.ts, which owns the config file format
export type ItemOptions = {
  types: string[];
  cam: boolean;
  mic: boolean;
  loop: boolean;
  volume: number;
  seconds: number;
};

export type SubfolderEntry = {
  name: string;
  path: string;
  isPlaylist: boolean;
};

// What get-folder-state returns: getFolderView in backend/config-api.ts
export type FolderView = {
  folder: string;
  baseFile: string | null;
  items: PlaylistItem[]; // in playlist order
  config: [string, ItemOptions][]; // every key, defaults filled in by the backend
  alerts: Alert[];
  hasConfig: boolean;
  isContainer: boolean; // no config file and no numbered media: nothing of its own to edit
  presetFile: string | null;
  presetStatus: PresetStatus;
};

// Mirrors PresetStatus in backend/preset-status.ts
export type PresetStatus = "none" | "current" | "outdated" | "unknown";

// Mirrors PlaylistSummary in backend/event-overview.ts
export type PlaylistSummary = {
  folder: string;
  name: string;
  items: number;
  errors: number;
  warnings: number;
  presetFile: string | null;
  presetStatus: PresetStatus;
  failure: string | null;
};

// playlist is false for a note about the selected folder, which is not a playlist
export type PresetReport = {
  folder: string;
  baseFile: string | null;
  alerts: Alert[];
  playlist: boolean;
  presetFile: string | null;
};

// Mirrors Thumbnail and ThumbnailRefresh in backend/thumbnail-cache.ts
export type Thumbnail = { file: string; version: number };
export type ThumbnailRefresh =
  | { status: "unchanged" }
  | { status: "new"; thumbnail: Thumbnail }
  | { status: "black" }
  | { status: "failed" };

// Mirrors preload/preload.ts. The preload, backend and ui are compiled separately, so this is
// kept in step by hand; keep the channel list there and here the same.
export interface FolderPlayerApi {
  onUpdateAvailable(cb: (version: string) => void): void;
  onUpdateProgress(cb: (progress: number) => void): void;
  onUpdateReady(cb: () => void): void;
  downloadUpdate(): void;
  installUpdate(): void;
  selectPlayFolder(currentFolder?: string): Promise<string | null>;
  createPreset(
    folderPath: string,
    enableBus: string,
    collapse: boolean,
    customParentFolder: string,
  ): Promise<PresetReport[]>;
  getLaunchFolder(): Promise<string | null>;
  onOpenFolder(cb: (folder: string) => void): void;
  getFolderPreviewImages(
    folderPath: string,
  ): Promise<{ paths: string[]; total: number }>;
  getCachedThumbnails(paths: string[]): Promise<Record<string, Thumbnail>>;
  refreshThumbnail(path: string): Promise<ThumbnailRefresh>;
  storeThumbnail(path: string, frame: string): Promise<ThumbnailRefresh>;
  getFolderState(folderPath: string): Promise<FolderView>;
  getEventOverview(folderPath: string): Promise<PlaylistSummary[]>;
  openPreset(presetFile: string): Promise<boolean>;
  showPreset(presetFile: string): Promise<boolean>;
  getNestedPlaylistAlerts(folderPath: string): Promise<Alert[]>;
  listSubfolders(folderPath: string): Promise<SubfolderEntry[]>;
  playMediaFile(filePath: string): Promise<boolean>;
  showFolder(folderPath: string): Promise<boolean>;
  folderExists(folderPath: string): Promise<boolean>;
  saveFolderConfig(data: {
    folderPath: string;
    config: [string, ItemOptions][];
  }): Promise<void>;
  zoomIn(): void;
  zoomOut(): void;
  zoomReset(): void;
  onChange(cb: (zoom: number) => void): void;
}

declare global {
  interface Window {
    api: FolderPlayerApi;
  }
}
