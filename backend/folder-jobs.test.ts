import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { defaultItemOptions } from "./config-file.js";
import { createPreset, saveFolderConfig } from "./folder-jobs.js";
import { writeConfigFile } from "./write-config.test-helper.js";

// A folder named `folderName` with a base preset and one video, removed after `run`
async function withFolder(
  folderName: string,
  run: (folderPath: string) => Promise<void>,
) {
  const parentPath = fs.mkdtempSync(path.join(os.tmpdir(), "folder-jobs-"));
  const folderPath = path.join(parentPath, folderName);
  try {
    fs.mkdirSync(folderPath);
    fs.writeFileSync(
      path.join(folderPath, "base.vmix"),
      "<Preset>\r\n<State />\r\n</Preset>",
    );
    fs.writeFileSync(path.join(folderPath, "01 Video.mp4"), "");
    await run(folderPath);
  } finally {
    fs.rmSync(parentPath, { recursive: true, force: true });
  }
}

const readConfigJson = (folderPath: string) =>
  JSON.parse(
    fs.readFileSync(path.join(folderPath, "folder-player.vfp"), "utf-8"),
  );

test("saveFolderConfig writes the item options to the folder's config file", async () => {
  await withFolder("Film Night", async (folderPath) => {
    await saveFolderConfig(folderPath, [
      ["1", { ...defaultItemOptions(), loop: true }],
    ]);

    assert.deepEqual(readConfigJson(folderPath).items, [
      { key: "1", loop: true },
    ]);
  });
});

test("saveFolderConfig rejects with the reason the options are invalid", async () => {
  await withFolder("Film Night", async (folderPath) => {
    await assert.rejects(
      saveFolderConfig(folderPath, [
        ["1", { ...defaultItemOptions(), volume: 9999 }],
      ]),
      /volume/i,
    );
  });
});

test("saveFolderConfig rejects for a folder that does not exist", async () => {
  await assert.rejects(
    saveFolderConfig(path.join(os.tmpdir(), "folder-jobs-missing"), []),
    /Folder does not exist/,
  );
});

test("createPreset writes the preset and reports the playlist", async () => {
  await withFolder("Film Night", async (folderPath) => {
    const report = await createPreset(folderPath, "", false, "", {
      trash: async () => {},
    });

    assert.deepEqual(
      report.map((entry) => [entry.folder, entry.playlist]),
      [[folderPath, true]],
    );
    assert.equal(fs.existsSync(path.join(folderPath, "Film Night.vmix")), true);
    assert.equal(readConfigJson(folderPath).preset, "Film Night.vmix");
  });
});

test("createPreset asks the main process to move an old preset to the Recycle Bin", async () => {
  await withFolder("Film Night", async (folderPath) => {
    const oldPath = path.join(folderPath, "Movie Night.vmix");
    fs.writeFileSync(oldPath, "<Preset />");
    writeConfigFile(folderPath, [], { preset: "Movie Night.vmix" });
    const trashed: string[] = [];

    const report = await createPreset(folderPath, "", false, "", {
      trash: async (filePath) => {
        trashed.push(filePath);
      },
    });

    assert.deepEqual(trashed, [oldPath]);
    assert.match(report[0].alerts[0].msg, /Moved the old preset/);
  });
});

test("createPreset reports an old preset the Recycle Bin refused as a warning", async () => {
  await withFolder("Film Night", async (folderPath) => {
    fs.writeFileSync(path.join(folderPath, "Movie Night.vmix"), "<Preset />");
    writeConfigFile(folderPath, [], { preset: "Movie Night.vmix" });

    const report = await createPreset(folderPath, "", false, "", {
      trash: () => Promise.reject(new Error("Recycle Bin is unavailable")),
    });

    assert.match(report[0].alerts[0].msg, /Recycle Bin is unavailable/);
  });
});

test("createPreset rejects with the reason a folder can't be used", async () => {
  await assert.rejects(
    createPreset(path.parse(os.tmpdir()).root, "", false, "", {
      trash: async () => {},
    }),
    /content folder instead of a filesystem root/,
  );
});
