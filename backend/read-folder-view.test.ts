import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { readFolderView } from "./read-folder-view.js";

test("readFolderView reads a folder's playlist items", async () => {
  const folderPath = fs.mkdtempSync(
    path.join(os.tmpdir(), "folder-player-view-"),
  );
  try {
    fs.writeFileSync(path.join(folderPath, "01 Video.mp4"), "");
    const view = await readFolderView(folderPath);
    assert.deepEqual(
      view.items.map((item) => item.key),
      ["1"],
    );
  } finally {
    fs.rmSync(folderPath, { recursive: true, force: true });
  }
});

test("readFolderView rejects with the reason a folder can't be opened", async () => {
  const folderPath = path.join(os.tmpdir(), "folder-player-view-missing");
  await assert.rejects(
    readFolderView(folderPath),
    /Content folder is not found or cannot be opened/,
  );
});
