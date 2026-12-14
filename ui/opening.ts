// The rules for opening a folder, with no DOM: what the sidebar does at once, what it does when
// the folder has been read, and what it restores when the read fails. The page wires the results
// to the tree, Recent folders and the editor.
import { chooseContentFolder, folderKey, isInside } from "./paths.js";

// What the sidebar shows. The provisional root is the folder shown as the content folder before
// it was read ("" when the content folder is confirmed), until its base preset says whether the
// content folder is the folder above it.
export type Opening = { contentFolder: string; provisionalRoot: string };

// What the page knows about the folder once it has been read
type ReadFolder = { hasConfig: boolean; baseFile: string | null };

// A folder outside the content folder becomes the content folder for now (shown as the root, and
// provisional); a folder inside it is only selected. The folder is already normalized.
export function startOpening(opening: Opening, folder: string) {
  const showAsRoot =
    !opening.contentFolder || !isInside(folder, opening.contentFolder);
  return {
    showAsRoot,
    provisionalRoot: showAsRoot ? folder : opening.provisionalRoot,
  };
}

// The content folder once the folder has been read. A playlist opens with the folder holding its
// base preset, so the days of an event are beside the day that was opened: the root changes to it
// when the folder was outside the content folder, or was itself the provisional root.
// recordRecent tells whether the content folder is added to Recent folders (a folder opened inside
// a confirmed content folder is not). A click on a folder inside a provisional root still records
// it.
export function finishOpening(
  opening: Opening,
  folder: string,
  read: ReadFolder,
) {
  const root = chooseContentFolder(folder, read);
  const isOutside =
    !opening.contentFolder || !isInside(folder, opening.contentFolder);
  const isProvisional = opening.provisionalRoot !== "";
  const rootChanged =
    isOutside ||
    (isProvisional &&
      folderKey(folder) === folderKey(opening.contentFolder) &&
      folderKey(root) !== folderKey(opening.contentFolder));
  return {
    contentFolder: rootChanged ? root : opening.contentFolder,
    rootChanged,
    isPlaylist:
      rootChanged && read.hasConfig && folderKey(root) === folderKey(folder),
    recordRecent: isOutside || isProvisional,
    provisionalRoot: "",
  };
}

// A folder that could not be read leaves the sidebar as it was: restoreRoot is the content folder
// to show again, or null when the root was never replaced and only the selection goes back
export function failOpening(opening: Opening, previousRoot: string) {
  return {
    restoreRoot: opening.provisionalRoot ? previousRoot : null,
    provisionalRoot: "",
  };
}
