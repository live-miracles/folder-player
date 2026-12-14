// What the page remembers in localStorage, read back with type and range checks so a corrupt or
// old value falls back to the default instead of breaking the page. No DOM: the storage is passed
// in, so tests can use a fake. The Recent folders list has its own reader in recent-folders.ts.

export type Store = Pick<Storage, "getItem" | "setItem">;

export const STORAGE_KEYS = {
  ENABLE_BUS: "enableBus",
  COLLAPSE_INPUTS: "collapseInputs",
  // The content folder, which is the root of the folder tree
  PLAY_FOLDER: "playFolder",
  CUSTOM_PARENT_FOLDER: "customParentFolder",
  RECENT_FOLDERS: "recentFolders",
  SIDEBAR_WIDTH: "sidebarWidth",
  SIDEBAR_COLLAPSED: "sidebarCollapsed",
  RECENT_COLLAPSED: "recentCollapsed",
  RECENT_HEIGHT: "recentHeight",
  RECENT_GROUPS_COLLAPSED: "recentGroupsCollapsed",
  TREE_EXPANDED: "treeExpanded",
  CONFIG_VIEW_MODE: "configViewMode",
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

// Null when the value is missing or storage can't be read
export function readText(store: Store, key: StorageKey): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function writeText(store: Store, key: StorageKey, value: string) {
  try {
    store.setItem(key, value);
  } catch {
    // Storage is full or unavailable: the setting is just not remembered
  }
}

function readJson(store: Store, key: StorageKey): unknown {
  try {
    return JSON.parse(readText(store, key) ?? "");
  } catch {
    return undefined;
  }
}

export function readFlag(store: Store, key: StorageKey) {
  return readText(store, key) === "1";
}

export function writeFlag(store: Store, key: StorageKey, on: boolean) {
  writeText(store, key, on ? "1" : "0");
}

// A size in pixels saved by a splitter; null when none is saved or it isn't a positive number
export function readSize(store: Store, key: StorageKey): number | null {
  const size = Number(readText(store, key));
  return Number.isFinite(size) && size > 0 ? size : null;
}

// ===== Preset settings =====

// The vMix bus the generated inputs send audio to; empty for none
export const BUSES = ["", "A", "B", "C", "D", "E", "F"] as const;
export type Bus = (typeof BUSES)[number];

export type PresetSettings = {
  enableBus: Bus;
  collapseInputs: boolean;
  customParentFolder: string;
};

export function readPresetSettings(store: Store): PresetSettings {
  const bus = readText(store, STORAGE_KEYS.ENABLE_BUS);
  return {
    enableBus: BUSES.find((b) => b === bus) ?? "A",
    collapseInputs: readFlag(store, STORAGE_KEYS.COLLAPSE_INPUTS),
    customParentFolder:
      readText(store, STORAGE_KEYS.CUSTOM_PARENT_FOLDER) ?? "",
  };
}

// ===== Sidebar layout =====

export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 560;
// The editor needs room for its buttons
const EDITOR_MIN_WIDTH = 400;
export const RECENT_MIN_HEIGHT = 90;
// The folder tree keeps at least this much of the sidebar
const TREE_MIN_HEIGHT = 300;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

// The sidebar never takes more than the window less the editor's minimum width
export function clampSidebarWidth(width: number, windowWidth: number) {
  return clamp(
    Math.round(width),
    SIDEBAR_MIN_WIDTH,
    Math.min(SIDEBAR_MAX_WIDTH, windowWidth - EDITOR_MIN_WIDTH),
  );
}

export function clampRecentHeight(height: number, sidebarHeight: number) {
  return clamp(
    Math.round(height),
    RECENT_MIN_HEIGHT,
    sidebarHeight - TREE_MIN_HEIGHT,
  );
}

// ===== Recent folders groups =====

export function readCollapsedGroups(store: Store): Set<string> {
  const data = readJson(store, STORAGE_KEYS.RECENT_GROUPS_COLLAPSED);
  if (!Array.isArray(data)) return new Set();
  return new Set(data.filter((key) => typeof key === "string"));
}

// The collapsed groups with the group's state switched
export function toggleCollapsedGroup(collapsed: Set<string>, key: string) {
  const next = new Set(collapsed);
  if (!next.delete(key)) next.add(key);
  return next;
}

// ===== Folder tree =====

// The open folders of each content folder, keyed by folderKey and oldest first
export type ExpandedFolders = Record<string, string[]>;

const EXPANDED_CONTENT_FOLDERS_LIMIT = 30;
const EXPANDED_FOLDERS_LIMIT = 300;

export function readExpandedFolders(store: Store): ExpandedFolders {
  const data = readJson(store, STORAGE_KEYS.TREE_EXPANDED);
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const result: ExpandedFolders = {};
  for (const [key, paths] of Object.entries(data)) {
    if (!Array.isArray(paths)) continue;
    const strings = paths.filter((p): p is string => typeof p === "string");
    if (strings.length > 0) result[key] = strings;
  }
  return result;
}

// Remembers the open folders of one content folder. It moves to the end, so the content
// folders opened longest ago are the ones dropped past the limit.
export function rememberExpanded(
  all: ExpandedFolders,
  key: string,
  paths: string[],
): ExpandedFolders {
  const next = { ...all };
  delete next[key];
  if (paths.length > 0) next[key] = paths.slice(0, EXPANDED_FOLDERS_LIMIT);
  const keys = Object.keys(next);
  for (const old of keys.slice(
    0,
    Math.max(0, keys.length - EXPANDED_CONTENT_FOLDERS_LIMIT),
  ))
    delete next[old];
  return next;
}

// ===== Playlist editor =====

export type ConfigViewMode = "list" | "preview";

export function readConfigViewMode(store: Store): ConfigViewMode {
  return readText(store, STORAGE_KEYS.CONFIG_VIEW_MODE) === "preview"
    ? "preview"
    : "list";
}
