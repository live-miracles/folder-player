import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createThumbnailCache } from "./thumbnail-cache.js";

const JPEG = Buffer.from("thumbnail-bytes");

type Setup = {
  root: string;
  cacheDir: string;
  contentDir: string;
  made: string[];
  fail: { value: boolean };
  open(): ReturnType<typeof createThumbnailCache>;
  original(name: string, size?: number, dir?: string): string;
  touch(file: string, size: number, mtimeMs?: number): void;
};

function setup(): Setup {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "thumb-cache-"));
  const cacheDir = path.join(root, "cache");
  const contentDir = path.join(root, "content");
  fs.mkdirSync(contentDir);
  const made: string[] = [];
  const fail = { value: false };
  const touch = (file: string, size: number, mtimeMs = 1_000_000) => {
    fs.writeFileSync(file, Buffer.alloc(size));
    fs.utimesSync(file, mtimeMs / 1000, mtimeMs / 1000);
  };
  return {
    root,
    cacheDir,
    contentDir,
    made,
    fail,
    open: () =>
      createThumbnailCache({
        dir: cacheDir,
        now: () => 5_000,
        makeThumbnail: (file) => {
          made.push(file);
          return fail.value
            ? Promise.reject(new Error("no thumbnailer"))
            : Promise.resolve(JPEG);
        },
      }),
    original: (name, size = 10, dir = contentDir) => {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name);
      touch(file, size);
      return file;
    },
    touch,
  };
}

test("a file that was never refreshed has no cached thumbnail", () => {
  const t = setup();
  assert.equal(t.open().lookup(t.original("1_a.jpg")), null);
});

test("a refresh makes a thumbnail that a later lookup returns", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.jpg");

  const result = await cache.refresh(file);
  assert.equal(result.status, "new");
  const hit = cache.lookup(file);
  assert.notEqual(hit, null);
  assert.deepEqual(fs.readFileSync(hit!.file), JPEG);
  assert.equal(hit!.version, 5_000);
});

test("a lookup does not touch the original", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.jpg");
  await cache.refresh(file);
  fs.rmSync(file);
  assert.notEqual(cache.lookup(file), null);
});

test("a refresh of an unchanged file makes no new thumbnail", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.jpg");
  await cache.refresh(file);

  assert.deepEqual(await cache.refresh(file), { status: "unchanged" });
  assert.equal(t.made.length, 1);
});

test("a changed size makes the next refresh report a new thumbnail", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.jpg", 10);
  await cache.refresh(file);

  t.touch(file, 20);
  assert.equal((await cache.refresh(file)).status, "new");
  assert.equal(t.made.length, 2);
});

test("a changed modified time makes the next refresh report a new thumbnail", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.jpg", 10);
  await cache.refresh(file);

  t.touch(file, 10, 2_000_000);
  assert.equal((await cache.refresh(file)).status, "new");
});

test("two files with the same name in different folders keep separate thumbnails", async () => {
  const t = setup();
  const cache = t.open();
  const one = t.original("1_a.jpg", 10, path.join(t.contentDir, "one"));
  const two = t.original("1_a.jpg", 10, path.join(t.contentDir, "two"));
  await cache.refresh(one);

  assert.equal(cache.lookup(two), null);
  await cache.refresh(two);
  assert.notEqual(cache.lookup(one)!.file, cache.lookup(two)!.file);
});

test("a failing thumbnailer reports failed and caches nothing", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.jpg");
  t.fail.value = true;

  assert.deepEqual(await cache.refresh(file), { status: "failed" });
  assert.equal(cache.lookup(file), null);
});

test("a file that can't be read reports failed", async () => {
  const t = setup();
  const result = await t.open().refresh(path.join(t.contentDir, "gone.jpg"));
  assert.deepEqual(result, { status: "failed" });
  assert.equal(t.made.length, 0);
});

test("nothing is written into the content folder", async () => {
  const t = setup();
  const file = t.original("1_a.jpg");
  const cache = t.open();
  await cache.refresh(file);
  cache.flush();
  assert.deepEqual(fs.readdirSync(t.contentDir), ["1_a.jpg"]);
});

test("a cache created again from the same folder keeps its thumbnails", async () => {
  const t = setup();
  const file = t.original("1_a.jpg");
  const first = t.open();
  await first.refresh(file);
  first.flush();

  const second = t.open();
  assert.notEqual(second.lookup(file), null);
  assert.deepEqual(await second.refresh(file), { status: "unchanged" });
  assert.equal(t.made.length, 1);
});

test("a missing index starts an empty cache", () => {
  const t = setup();
  assert.equal(t.open().lookup(t.original("1_a.jpg")), null);
});

test("a corrupt index starts an empty cache that still works", async () => {
  const t = setup();
  const file = t.original("1_a.jpg");
  const first = t.open();
  await first.refresh(file);
  first.flush();
  const index = fs
    .readdirSync(t.cacheDir)
    .find((name) => name.endsWith(".json"))!;
  fs.writeFileSync(path.join(t.cacheDir, index), "{ not json");

  const second = t.open();
  assert.equal(second.lookup(file), null);
  assert.equal((await second.refresh(file)).status, "new");
});
