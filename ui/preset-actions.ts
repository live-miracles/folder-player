import { showErrorAlert } from "./utils.js";

// Messages are drawn under an open dialog, so it is closed before one is shown
function showPresetError(message: string) {
  document
    .querySelectorAll<HTMLDialogElement>("dialog[open]")
    .forEach((dialog) => dialog.close());
  showErrorAlert(message);
}

export async function openPreset(presetFile: string) {
  if (!(await window.api.openPreset(presetFile)))
    showPresetError(
      "Could not open the preset. Check that vMix is installed on this PC and the preset is still in the folder.",
    );
}

export async function showPreset(presetFile: string) {
  if (!(await window.api.showPreset(presetFile)))
    showPresetError("The preset is no longer in the folder.");
}
