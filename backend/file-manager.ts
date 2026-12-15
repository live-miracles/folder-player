import fs from "fs";
import path from "path";

export const FILE_TYPES = {
  IMAGE: "Image",
  VIDEO: "Video",
  AUDIO: "AudioFile",
  FOLDER: "Photos",
  POWERPOINT: "PowerPoint",
};

export function getLeadingNumbers(text: string) {
  const match = text.match(/^(\d+)(?:_(\d+))?/);
  if (!match) return [-1, -1];

  const first = Number(match[1]);
  const second = match[2] !== undefined ? Number(match[2]) : -1;

  return [first, second];
}

export function getLeadingKeys(text: string) {
  const match = text.match(/^[\d_+]+/);
  if (!match) return [""];

  const keys = match[0]
    .split("+")
    .map((key) => getLeadingNumbers(key))
    .filter(([first]) => first !== -1)
    .map(
      ([first, second]) =>
        `${String(first)}${second !== -1 ? `_${String(second)}` : ""}`,
    );

  return keys.length > 0 ? keys : [""];
}

export function compareFiles(a: string, b: string) {
  const [a1, a2] = getLeadingNumbers(a);
  const [b1, b2] = getLeadingNumbers(b);
  if (a1 === -1 && b1 === -1) return 0;
  if (a1 === -1) return 1;
  if (b1 === -1) return -1;
  if (a1 !== b1) return a1 - b1;
  if (a2 !== b2) return a2 - b2;
  return a.localeCompare(b);
}

// The type of a file from its name alone, for callers that already know whether it is a folder
export function fileTypeOf(filePath: string, isDirectory: boolean) {
  const IMAGE_EXT = [".jpg", ".png", ".jpeg"];
  const POWERPOINT_EXT = [".pptx"];
  const VIDEO_EXT = [
    ".mp4",
    ".mov",
    ".m4p",
    ".m4v",
    ".mkv",
    ".avi",
    ".wmv",
    ".mpg",
    ".mpeg",
    ".ts",
    ".m2ts",
    ".mts",
  ];
  const AUDIO_EXT = [".mp3", ".wav", ".m4a", ".aac", ".wma", ".flac", ".ogg"];

  if (isDirectory) return FILE_TYPES.FOLDER;
  const ext = path.extname(filePath).toLowerCase();

  if (IMAGE_EXT.includes(ext)) return FILE_TYPES.IMAGE;
  if (POWERPOINT_EXT.includes(ext)) return FILE_TYPES.POWERPOINT;
  if (VIDEO_EXT.includes(ext)) return FILE_TYPES.VIDEO;
  if (AUDIO_EXT.includes(ext)) return FILE_TYPES.AUDIO;

  return null;
}

export function getFileType(filePath: string) {
  return fileTypeOf(filePath, fs.statSync(filePath).isDirectory());
}

// For the main process, where a stat on a network share must not block the window
export async function getFileTypeAsync(filePath: string) {
  return fileTypeOf(filePath, (await fs.promises.stat(filePath)).isDirectory());
}

function addFile(
  fileMap: Map<string, { path: string; type: string; id: string }[]>,
  key: string,
  file: { path: string; type: string; id: string },
) {
  if (!fileMap.has(key)) fileMap.set(key, []);
  fileMap.get(key)!.push(file);
}

export function getFolderFiles(folderPath: string) {
  const fileNames = fs.readdirSync(folderPath, "utf8");

  fileNames.sort(compareFiles);

  const fileMap = new Map<
    string,
    { path: string; type: string; id: string }[]
  >();
  for (const name of fileNames) {
    const fullPath = path.join(folderPath, name);
    const type = getFileType(fullPath);

    if (!type) continue;

    for (const key of getLeadingKeys(name)) {
      if (key === "") continue;
      addFile(fileMap, key, {
        path: fullPath,
        type: type,
        id: crypto.randomUUID(),
      });
    }
  }

  return fileMap;
}

// Async, so listing a photo folder on a slow network share never stalls the main process
export async function getFolderPreviewImages(folderPath: string) {
  // The listing says which entries are folders, so no file is stat-ed one by one
  const entries = (
    await fs.promises.readdir(folderPath, { withFileTypes: true })
  ).sort((a, b) => compareFiles(a.name, b.name));
  const imagePaths = entries
    .filter(
      (entry) =>
        fileTypeOf(entry.name, entry.isDirectory()) === FILE_TYPES.IMAGE,
    )
    .map((entry) => path.join(folderPath, entry.name));

  return {
    paths: imagePaths.slice(0, 4),
    total: imagePaths.length,
  };
}
