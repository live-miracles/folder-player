// The playlist editor's rules with no DOM: the loaded item options with the page's edits applied,
// and when Save is enabled. config.ts reads the fields off the page and passes them in. The
// backend checks the values and writes the config file, so this knows nothing about its format.

import type { FolderView, ItemOptions } from "./types.js";

// A file type shown for a key, in page order
export type TypeTag = { key: string; type: string };

// One option field on the page. name is cam, mic or loop for a switch, % for the volume and s for
// the seconds per slide.
export type OptionField = {
  key: string;
  name: string;
  checked: boolean;
  value: string;
};

export type EditedConfig = [string, ItemOptions][];

// The loaded config with the page's fields applied. The types of a key are the ones the page shows,
// which are the folder's current files. An emptied number field becomes NaN, so the backend can
// reject it and the editor can show it empty again.
export function applyEdits(
  loaded: EditedConfig,
  typeTags: TypeTag[],
  fields: OptionField[],
): EditedConfig {
  const config = new Map(
    loaded.map(([key, item]): [string, ItemOptions] => [
      key,
      { ...item, types: [...item.types] },
    ]),
  );

  const typesByKey = new Map<string, string[]>();
  for (const { key, type } of typeTags) {
    typesByKey.set(key, [...(typesByKey.get(key) ?? []), type]);
  }
  for (const [key, types] of typesByKey) {
    const item = config.get(key);
    if (item) item.types = types;
  }

  for (const { key, name, checked, value } of fields) {
    const item = config.get(key);
    if (!item) continue;
    if (name === "cam" || name === "mic" || name === "loop")
      item[name] = checked;
    else if (name === "%") item.volume = parseInt(value);
    else if (name === "s") item.seconds = parseInt(value);
  }

  return Array.from(config);
}

// Whether the edits differ from the config as first shown. NaN is written as null by
// JSON.stringify, so an emptied field counts as an edit.
export function isEdited(edited: EditedConfig, shown: EditedConfig) {
  return JSON.stringify(edited) !== JSON.stringify(shown);
}

// Save is enabled when there are edits, or when a playlist has no config file yet: then Save
// creates it from the defaults. A container has nothing of its own to save.
export function canSave(
  view: Pick<FolderView, "hasConfig" | "isContainer">,
  edited: boolean,
) {
  return edited || (!view.hasConfig && !view.isContainer);
}
