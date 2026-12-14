import assert from "node:assert/strict";
import test from "node:test";

import { loadFolderTiles } from "./folder-tiles.js";

const preview = { paths: ["a.jpg", "b.jpg"], total: 6 };

test("a photo folder's tiles come back with the count left over", async () => {
  const tiles = await loadFolderTiles(
    () => Promise.resolve(preview),
    () => true,
  );
  assert.deepEqual(tiles, { paths: ["a.jpg", "b.jpg"], remaining: 4 });
});

test("a photo folder that can't be read has no tiles", async () => {
  const tiles = await loadFolderTiles(
    () => Promise.reject(new Error("share offline")),
    () => true,
  );
  assert.equal(tiles, null);
});

test("a photo folder with no images has no tiles", async () => {
  const tiles = await loadFolderTiles(
    () => Promise.resolve({ paths: [], total: 0 }),
    () => true,
  );
  assert.equal(tiles, null);
});

test("tiles read for a folder that is no longer shown are dropped", async () => {
  let shown = true;
  const tiles = await loadFolderTiles(
    () => {
      shown = false;
      return Promise.resolve(preview);
    },
    () => shown,
  );
  assert.equal(tiles, null);
});
