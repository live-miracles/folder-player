import assert from "node:assert/strict";
import test from "node:test";

import { loadFolderTiles, tileCells } from "./folder-tiles.js";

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

test("a folder of two pictures fills two tiles and leaves two empty", () => {
  assert.deepEqual(tileCells({ paths: ["a.jpg", "b.jpg"], remaining: 0 }), [
    { path: "a.jpg", more: 0 },
    { path: "b.jpg", more: 0 },
    { path: null, more: 0 },
    { path: null, more: 0 },
  ]);
});

test("the fourth tile of a bigger folder shows how many more there are", () => {
  const cells = tileCells({
    paths: ["a.jpg", "b.jpg", "c.jpg", "d.jpg"],
    remaining: 3,
  });
  assert.deepEqual(
    cells.map((cell) => cell.more),
    [0, 0, 0, 3],
  );
});

test("a folder of exactly four pictures shows no count", () => {
  const cells = tileCells({
    paths: ["a.jpg", "b.jpg", "c.jpg", "d.jpg"],
    remaining: 0,
  });
  assert.equal(cells[3].more, 0);
});
