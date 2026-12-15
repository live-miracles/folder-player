// Example scenario (vMix Folder Player README demo). Copy it to the scratchpad and adapt.
// Run: <electron> record.mjs --app <repo>/dist/main.js --scenario this.mjs --out <dir>

const DEMO = process.env.DEMO_DIR ?? "L:\\Film Night"; // short drive letter mapped with `subst`

import fs from "fs";
import path from "path";

// Runs before the app loads: reset files earlier runs wrote, and stub native
// dialogs so the demo never blocks on them
export function setup({ dialog }) {
  for (const f of ["folder-player.vfp", "Film Night.vmix"]) {
    fs.rmSync(path.join(DEMO, f), { force: true });
  }
  dialog.showOpenDialogSync = () => [DEMO];
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [DEMO] });
}

// Every thumbnail of the preview view has faded in (none is still a placeholder)
const THUMBNAILS_READY = `[...document.querySelectorAll('#config-preview-view .thumb-placeholder')]
  .every((p) => p.parentElement.classList.contains('is-ready'))`;

export default async function run(d) {
  // Thumbnails are made on a folder's first view, which takes seconds. Warm the cache
  // before recording, then reset the page to its empty start.
  await d.click("#select-play-folder-btn", { wait: 500 });
  await d.click("#config-preview-view-btn", { wait: 300 });
  await d.waitFor({ js: THUMBNAILS_READY }, { timeout: 30000 });
  await d.js("localStorage.clear(); location.reload()");
  await d.waitFor("#select-play-folder-btn");

  d.record.start();
  await d.sleep(700); // a beat on the empty start screen

  // Browse opens the folder in the sidebar and its playlist in the editor, which opens
  // in the list view
  await d.click("#select-play-folder-btn", { wait: 1500 });
  await d.shot("config-list");

  await d.click("#config-preview-view-btn", { wait: 300 });
  await d.waitFor({ js: THUMBNAILS_READY }); // cached, so this takes a moment
  await d.sleep(600);

  // Hidden checkbox inputs ignore a visible click: tag and click their <label>
  const card = `[...document.querySelectorAll('#config-preview-view section')].find(s => s.textContent.includes('03 Host'))`;
  const cam = await d.tag(
    `${card}.querySelectorAll('input[type=checkbox]')[0].closest('label')`,
    "demo-cam",
  );
  const mic = await d.tag(
    `${card}.querySelectorAll('input[type=checkbox]')[1].closest('label')`,
    "demo-mic",
  );
  await d.click(cam, { wait: 1100 });
  await d.click(mic, { wait: 1100 });
  await d.shot("config-preview");

  await d.click("#save-config-btn", { wait: 1200 });
  await d.click("#generate-preset-btn", { wait: 300 });
  await d.waitFor({
    js: `document.getElementById('create-preset-alerts').open`,
  });
  await d.sleep(1900);
  await d.shot("report");
  await d.record.stop();

  // Prove the demo's actions took effect: the config should have an item for key 3 with
  // types Image, cam and mic
  d.log(
    "saved config:\n" +
      fs.readFileSync(path.join(DEMO, "folder-player.vfp"), "utf8"),
  );
  d.log("preset written: " + fs.existsSync(path.join(DEMO, "Film Night.vmix")));
}
