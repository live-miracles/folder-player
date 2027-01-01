import crypto from "crypto";
import fs from "fs";
import path from "path";

import { getPresetName, type BasePreset } from "./base-preset.js";
import type { PlaylistItem } from "./playlist.js";

// Whether the folder's generated preset still matches what it was built from. "unknown" is a
// preset with nothing to compare: made by an older version, or its base preset is gone.
export type PresetStatus = "none" | "current" | "outdated" | "unknown";

// Identifies what a preset is built from: the base preset, and each item's files and options.
// File times are left out because copying a folder changes them, and folder paths because a
// share can have another drive letter on another PC.
export function getPresetFingerprint(
  base: Extract<BasePreset, { status: "found" }>,
  items: PlaylistItem[],
) {
  const source = [
    base.xml,
    items.map(({ key, files, options }) => [
      key,
      files.map((file) => [path.basename(file.path), file.type]),
      options.cam,
      options.mic,
      options.loop,
      options.volume,
      options.seconds,
    ]),
  ];
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(source))
    .digest("hex");
}

export function getPresetState(
  folderPath: string,
  base: BasePreset,
  items: PlaylistItem[],
  savedFingerprint: string | null,
): { presetFile: string | null; presetStatus: PresetStatus } {
  const presetFile = path.join(folderPath, getPresetName(folderPath));
  if (!fs.existsSync(presetFile))
    return { presetFile: null, presetStatus: "none" };
  if (!savedFingerprint || base.status !== "found")
    return { presetFile, presetStatus: "unknown" };
  return {
    presetFile,
    presetStatus:
      getPresetFingerprint(base, items) === savedFingerprint
        ? "current"
        : "outdated",
  };
}
