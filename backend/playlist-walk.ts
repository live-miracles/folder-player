import fs from "fs";
import path from "path";

import { isHiddenFolder } from "./config-api.js";
import { hasConfigFileAsync } from "./config-file.js";

const MAX_TRAVERSED_DIRECTORIES = 1000;
const MAX_DIRECTORY_ENTRIES = 1000;

// The playlists a folder stands for: the folder itself when it is one, otherwise every playlist
// below it. A playlist is a folder with a config file, and nothing inside one is a playlist
// (ADR 0002), so the walk stops at each playlist and never reads its photo folders.
export async function findPlaylists(folderPath: string): Promise<string[]> {
  const resolvedFolderPath = path.resolve(folderPath);
  if (path.parse(resolvedFolderPath).root === resolvedFolderPath) {
    throw new Error(
      "Please select a content folder instead of a filesystem root.",
    );
  }

  const playlists: string[] = [];
  let traversedDirectories = 0;

  async function readSubfolders(currentPath: string) {
    traversedDirectories++;
    if (traversedDirectories > MAX_TRAVERSED_DIRECTORIES) {
      throw new Error(
        `The selected folder contains more than ${MAX_TRAVERSED_DIRECTORIES} directories. Please select a more specific content folder.`,
      );
    }

    const entries = await fs.promises.readdir(currentPath, {
      withFileTypes: true,
    });
    if (entries.length > MAX_DIRECTORY_ENTRIES) {
      throw new Error(
        `The folder '${currentPath}' contains more than ${MAX_DIRECTORY_ENTRIES} entries. Please select a more specific content folder.`,
      );
    }
    return entries
      .filter((entry) => entry.isDirectory() && !isHiddenFolder(entry.name))
      .map((entry) => path.join(currentPath, entry.name));
  }

  async function traverse(currentPath: string) {
    if (await hasConfigFileAsync(currentPath)) {
      playlists.push(currentPath);
      return;
    }
    for (const subfolder of await readSubfolders(currentPath)) {
      await traverse(subfolder);
    }
  }

  await traverse(folderPath);
  return playlists;
}
