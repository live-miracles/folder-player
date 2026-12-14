export type FolderTiles = { paths: string[]; remaining: number };

// Reads a photo folder's tiles after the view is drawn. Gives null when the folder
// can't be read, has no images, or is no longer the one shown, so a late answer
// never fills tiles that belong to another folder.
export async function loadFolderTiles(
  read: () => Promise<{ paths: string[]; total: number }>,
  isStillShown: () => boolean,
): Promise<FolderTiles | null> {
  try {
    const { paths, total } = await read();
    if (!isStillShown() || paths.length === 0) return null;
    return { paths, remaining: total - paths.length };
  } catch {
    return null;
  }
}
