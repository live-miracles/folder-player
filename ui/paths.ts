// Folder path helpers for the sidebar and Recent folders. Pure functions with no DOM, so they can
// be tested. Paths are Windows paths (drive or UNC share, backslashes), but forward slashes work.

// Trims the path and drops trailing separators, so a folder with and without a closing backslash
// is one folder. A drive or filesystem root keeps its separator.
export function normalizeFolderPath(folder: string) {
  const trimmed = folder.trim();
  const stripped = trimmed.replace(/[\\/]+$/, "");
  if (stripped === "" || /^[a-zA-Z]:$/.test(stripped)) {
    return trimmed.slice(0, stripped.length + 1);
  }
  return stripped;
}

// Windows paths ignore case, so folders that differ only by case are the same folder
export function folderKey(folder: string) {
  return normalizeFolderPath(folder).toLowerCase();
}

export function parentPath(filePath: string) {
  const end = filePath.search(/[\\/][^\\/]*$/);
  return end > 0 ? filePath.slice(0, end) : null;
}

export function baseName(folderPath: string) {
  return (
    folderPath
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() || folderPath
  );
}

// The path of folder below root ("Day 1"), or null when folder is not inside root
export function below(folder: string, root: string) {
  const trimmed = root.replace(/[\\/]+$/, "");
  if (
    folder.length > trimmed.length &&
    folder.toLowerCase().startsWith(trimmed.toLowerCase()) &&
    /[\\/]/.test(folder.charAt(trimmed.length))
  ) {
    return folder.slice(trimmed.length + 1);
  }
  return null;
}

// Whether folder is root itself or somewhere inside it
export function isInside(folder: string, root: string) {
  return (
    folderKey(folder) === folderKey(root) ||
    below(normalizeFolderPath(folder), root) !== null
  );
}

// The folders to open in the tree to show folder: root first, folder itself last. Empty when
// folder is not inside root.
export function pathFromRoot(root: string, folder: string) {
  const cleanRoot = normalizeFolderPath(root);
  const relative = below(normalizeFolderPath(folder), cleanRoot);
  if (relative === null)
    return folderKey(folder) === folderKey(root) ? [cleanRoot] : [];

  const separator =
    cleanRoot.includes("\\") || !cleanRoot.includes("/") ? "\\" : "/";
  const joinedRoot = cleanRoot.replace(/[\\/]+$/, "");
  const path = [cleanRoot];
  let current = joinedRoot;
  for (const part of relative.split(/[\\/]+/)) {
    current += separator + part;
    path.push(current);
  }
  return path;
}

// Where the folder is, for the line under its name: the folder it is in, with the middle of a long
// path left out. "\\server\share\a\b\c\d" becomes "\\server\share\…\d".
export function shortLocation(folder: string) {
  const parent = parentPath(normalizeFolderPath(folder));
  if (!parent) return null;

  const isUnc = /^[\\/]{2}/.test(parent);
  const parts = parent.split(/[\\/]+/).filter(Boolean);
  const headLength = isUnc ? 2 : 1; // \\server\share, or a drive
  // A drive or a share has no folder above it to show
  if (parts.length < headLength || (parts.length === headLength && !isUnc))
    return null;
  if (parts.length <= headLength + 2) return parent;

  const head = (isUnc ? "\\\\" : "") + parts.slice(0, headLength).join("\\");
  return `${head}\\…\\${parts[parts.length - 1]}`;
}

// A file by its name and the folder it is in, which is the part of a long path people look for:
// "base.vmix · Summit". A file directly on a drive or share has only its name.
export function shortFileLabel(filePath: string) {
  const parent = parentPath(filePath);
  const folder = parent ? baseName(parent) : "";
  const isNamed = folder !== "" && !/^[a-zA-Z]:$/.test(folder);
  return isNamed ? `${baseName(filePath)} · ${folder}` : baseName(filePath);
}

// The title of a folder in the editor: its path below the content folder ("Day 1 / Morning"), or
// its own name when it is the content folder
export function relativeTitle(root: string, folder: string) {
  const relative = below(normalizeFolderPath(folder), root);
  return relative === null
    ? baseName(folder)
    : relative.split(/[\\/]+/).join(" / ");
}

// The folder that becomes the content folder when a folder is opened. For a playlist it is the
// folder holding its base preset, when that is the playlist itself or the folder it is in: opening
// Day 3 of an event shows the other days beside it. Otherwise it is the folder itself.
export function chooseContentFolder(
  selected: string,
  state: { hasConfig: boolean; baseFile: string | null },
) {
  const folder = normalizeFolderPath(selected);
  if (!state.hasConfig || !state.baseFile) return folder;

  const holder = parentPath(state.baseFile);
  if (!holder) return folder;
  const parent = parentPath(folder);
  const isNear =
    folderKey(holder) === folderKey(folder) ||
    (parent !== null && folderKey(holder) === folderKey(parent));
  return isNear ? normalizeFolderPath(holder) : folder;
}
