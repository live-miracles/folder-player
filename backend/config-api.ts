import fs from "fs";
import path from "path";

import { getFolderFiles, compareFiles } from "./file-manager.js";
import {
  getItemOptions,
  hasConfigFileAsync,
  readConfig,
} from "./config-file.js";
import {
  findBasePreset,
  getBasePresetAlerts,
  getExtraPresetNames,
} from "./base-preset.js";
import { buildPlaylist } from "./playlist.js";
import { getPresetState } from "./preset-status.js";
import type { Alert } from "./types.js";
export const ALERT = { ERROR: "error", WARNING: "warning" };

export function getFolderState(folderPath: string) {
  const configFile = readConfig(folderPath);
  let files: ReturnType<typeof getFolderFiles>;
  try {
    files = getFolderFiles(folderPath);
  } catch (err) {
    if (isFolderReadError(err)) {
      throw new Error(
        `Content folder is not found or cannot be opened: ${folderPath}`,
        { cause: err },
      );
    }
    throw err;
  }
  const config = configFile?.config ?? null;
  const basePreset = findBasePreset(folderPath);
  const playlist = buildPlaylist(files, config);

  const alerts: Alert[] = [
    ...getBasePresetAlerts(basePreset, config ?? new Map()),
    ...getExtraPresetAlerts(folderPath, configFile?.preset ?? null),
    ...playlist.alerts,
    ...(configFile?.alerts ?? []),
  ].sort((a, b) => compareFiles(a.key, b.key));

  return {
    folder: folderPath,
    config,
    preset: configFile?.preset ?? null,
    files,
    items: playlist.items,
    alerts,
    basePreset,
    baseFile: basePreset.status === "found" ? basePreset.path : null,
    ...getPresetState(
      folderPath,
      basePreset,
      playlist.items,
      configFile?.presetFingerprint ?? null,
    ),
  };
}

// What the playlist editor shows for a folder, as plain data for IPC
export function getFolderView(folderPath: string) {
  const state = getFolderState(folderPath);
  const hasConfig = state.config !== null;
  // A folder with no config file and no numbered media is a container, or an empty folder: it
  // has no playlist of its own to edit
  const isContainer = !hasConfig && state.items.length === 0;

  // Every key with files or config, defaults filled in, so the page never needs its own
  const keys = new Set([
    ...state.items.map((item) => item.key),
    ...(state.config?.keys() ?? []),
  ]);

  return {
    folder: state.folder,
    baseFile: state.baseFile,
    items: state.items,
    config: Array.from(keys).map((key) => [
      key,
      getItemOptions(state.config, key),
    ]),
    // Base preset and config checks don't apply to a grouping folder
    alerts: isContainer ? [] : state.alerts,
    hasConfig,
    isContainer,
    presetFile: state.presetFile,
    presetStatus: state.presetStatus,
  };
}

// storedPreset is the preset the config file says was generated last: when it is still here
// under another name than the folder's, the folder was renamed
function getExtraPresetAlerts(
  folderPath: string,
  storedPreset: string | null,
): Alert[] {
  const extraPresets = getExtraPresetNames(folderPath);
  const oldPreset = extraPresets.find(
    (name) => name.toLowerCase() === storedPreset?.toLowerCase(),
  );
  const others = extraPresets.filter((name) => name !== oldPreset);

  const alerts: Alert[] = [];
  if (others.length > 0) {
    alerts.push({
      key: "",
      type: ALERT.WARNING,
      msg: `Folder has additional .vmix presets besides the base and the generated one. This can be confusing for operators.`,
      files: others,
    });
  }
  if (oldPreset) {
    alerts.push({
      key: "",
      type: ALERT.WARNING,
      msg: `'${oldPreset}' is the preset from the folder's old name; it moves to the Recycle Bin the next time you create the preset.`,
      files: [oldPreset],
    });
  }
  return alerts;
}

function isFolderReadError(error: unknown) {
  const code = (error as NodeJS.ErrnoException)?.code;
  return ["ENOENT", "ENOTDIR", "EACCES", "EPERM", "UNKNOWN"].includes(
    code ?? "",
  );
}

// Folders directly inside a playlist are never playlists, so one that has a config file of its own
// is ignored: say so, because an operator may expect it to be built. Read apart from the folder's
// state because it looks inside every subfolder, which is slow on a network share.
export async function getNestedPlaylistAlerts(
  folderPath: string,
): Promise<Alert[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(folderPath, { withFileTypes: true });
  } catch {
    return [];
  }

  const folders = entries.filter((entry) => entry.isDirectory());
  const hasConfig = await mapWithConcurrency(folders, (entry) =>
    hasConfigFileAsync(path.join(folderPath, entry.name)),
  );
  const nested = folders
    .filter((_, index) => hasConfig[index])
    .map((entry) => entry.name)
    .sort(naturalCompare);
  if (nested.length === 0) return [];

  return [
    {
      key: "",
      type: ALERT.WARNING,
      msg: `Folders inside a playlist are not playlists. ${nested.length === 1 ? "This folder has" : "These folders have"} a config file of its own, so ${nested.length === 1 ? "it is" : "they are"} ignored. Select ${nested.length === 1 ? "it" : "each one"} to build ${nested.length === 1 ? "it" : "them"}.`,
      files: nested,
    },
  ];
}

export type SubfolderEntry = {
  name: string;
  path: string;
  isPlaylist: boolean;
};

// Folders nobody puts playlists in
const HIDDEN_FOLDERS = new Set(["$recycle.bin", "system volume information"]);

export function isHiddenFolder(name: string) {
  return (
    name.startsWith(".") ||
    name.startsWith("$") ||
    HIDDEN_FOLDERS.has(name.toLowerCase())
  );
}

const LISTING_CONCURRENCY = 8;

// Day 2 before Day 10
export function naturalCompare(a: string, b: string) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

// Runs the check on every item a few at a time, so a big folder doesn't queue hundreds of
// reads on a network share at once. Results are in the order of the items.
async function mapWithConcurrency<T, R>(
  items: T[],
  check: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await check(items[index]);
    }
  };
  await Promise.all(Array.from({ length: LISTING_CONCURRENCY }, worker));
  return results;
}

// The folders directly inside folderPath for the sidebar tree, in natural order, each marked when
// it has a config file. Reads one level only and never blocks the main process: the folder may be
// on a network share.
export async function listSubfolders(
  folderPath: string,
): Promise<SubfolderEntry[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(folderPath, { withFileTypes: true });
  } catch (err) {
    if (isFolderReadError(err)) {
      throw new Error(
        `Folder is not found or cannot be opened: ${folderPath}`,
        {
          cause: err,
        },
      );
    }
    throw err;
  }

  const folders = entries
    .filter((entry) => entry.isDirectory() && !isHiddenFolder(entry.name))
    .map((entry) => ({
      name: entry.name,
      path: path.join(folderPath, entry.name),
    }));

  const isPlaylist = await mapWithConcurrency(folders, (folder) =>
    hasConfigFileAsync(folder.path),
  );
  return folders
    .map((folder, index) => ({ ...folder, isPlaylist: isPlaylist[index] }))
    .sort((a, b) => naturalCompare(a.name, b.name));
}

// Whether the folder can be read: false for a missing folder or an unreachable share
export async function folderExists(folderPath: string, timeoutMs = 8000) {
  const check = fs.promises.stat(folderPath).then(
    (stat) => stat.isDirectory(),
    () => false,
  );
  const timeout = new Promise<boolean>((resolve) =>
    setTimeout(() => resolve(false), timeoutMs),
  );
  return Promise.race([check, timeout]);
}
