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
  black: Set<string>;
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
  const black = new Set<string>();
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
    black,
    open: () =>
      createThumbnailCache({
        dir: cacheDir,
        now: () => 5_000,
        isBlackFrame: (file) => black.has(file),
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

test("a copy of a file under another name and folder reuses the thumbnail", async () => {
  const t = setup();
  const cache = t.open();
  const one = t.original("1_a.jpg", 10, path.join(t.contentDir, "one"));
  const two = t.original("renamed.JPG", 10, path.join(t.contentDir, "two"));
  await cache.refresh(one);

  const result = await cache.refresh(two);
  assert.equal(result.status, "new");
  assert.equal(t.made.length, 1);
  const hit = cache.lookup(two)!;
  assert.notEqual(hit.file, cache.lookup(one)!.file);
  assert.deepEqual(fs.readFileSync(hit.file), JPEG);
  assert.deepEqual(await cache.refresh(two), { status: "unchanged" });
});

test("a file with a different size, time or extension is not taken for a copy", async () => {
  const t = setup();
  const cache = t.open();
  await cache.refresh(t.original("1_a.jpg", 10));
  const dir = path.join(t.contentDir, "other");
  const otherSize = t.original("b.jpg", 11, dir);
  const otherExtension = t.original("c.png", 10, dir);
  const otherTime = path.join(dir, "d.jpg");
  t.touch(otherTime, 10, 2_000_000);

  for (const file of [otherSize, otherExtension, otherTime]) {
    await cache.refresh(file);
  }
  assert.equal(t.made.length, 4);
});

test("a copy whose original thumbnail is gone makes its own thumbnail", async () => {
  const t = setup();
  const cache = t.open();
  const one = t.original("1_a.jpg", 10, path.join(t.contentDir, "one"));
  await cache.refresh(one);
  fs.rmSync(cache.lookup(one)!.file);

  await cache.refresh(t.original("b.jpg", 10, path.join(t.contentDir, "two")));
  assert.equal(t.made.length, 2);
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

test("a black frame is reported and not cached", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.mp4");
  t.black.add(file);

  assert.deepEqual(await cache.refresh(file), { status: "black" });
  assert.equal(cache.lookup(file), null);
});

test("a stored frame is returned by the next lookup", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.mp4");
  t.black.add(file);
  await cache.refresh(file);

  const stored = await cache.store(file, Buffer.from("frame-at-2s"));
  assert.equal(stored.status, "new");
  const hit = cache.lookup(file);
  assert.deepEqual(fs.readFileSync(hit!.file), Buffer.from("frame-at-2s"));
  assert.deepEqual(await cache.refresh(file), { status: "unchanged" });
});

test("a stored frame is replaced after its video changes", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.mp4", 10);
  t.black.add(file);
  await cache.store(file, Buffer.from("old-frame"));

  t.touch(file, 20);
  t.black.delete(file);
  assert.equal((await cache.refresh(file)).status, "new");
  assert.deepEqual(fs.readFileSync(cache.lookup(file)!.file), JPEG);
});

test("a changed video whose new frame is black drops its old thumbnail", async () => {
  const t = setup();
  const cache = t.open();
  const file = t.original("1_a.mp4", 10);
  await cache.refresh(file);

  t.touch(file, 20);
  t.black.add(file);
  assert.deepEqual(await cache.refresh(file), { status: "black" });
  assert.equal(cache.lookup(file), null);
});

test("storing a frame for a file that can't be read reports failed", async () => {
  const t = setup();
  const result = await t
    .open()
    .store(path.join(t.contentDir, "gone.mp4"), Buffer.from("x"));
  assert.deepEqual(result, { status: "failed" });
});

const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;

// A cache whose clock the test moves, to cover the sweep
function sweepSetup() {
  const s = setup();
  const clock = { now: 0 };
  const cache = createThumbnailCache({
    dir: s.cacheDir,
    now: () => clock.now,
    isBlackFrame: () => false,
    makeThumbnail: () => Promise.resolve(JPEG),
  });
  const cached = (file: string) =>
    fs.readdirSync(s.cacheDir).includes(thumbnailName(cache, file));
  return { ...s, clock, cache, cached };
}

// The cache names thumbnails itself, so find one by its picture file
function thumbnailName(
  cache: ReturnType<typeof createThumbnailCache>,
  originalPath: string,
): string {
  const thumbnail = cache.lookup(originalPath);
  return thumbnail ? path.basename(thumbnail.file) : "";
}

test("the sweep removes a thumbnail not used for more than 7 days", async () => {
  const s = sweepSetup();
  const file = s.original("old.png");
  await s.cache.refresh(file);
  const jpg = s.cache.lookup(file)!.file;
  s.clock.now = 7 * DAY_MS + 1;
  await s.cache.sweep();
  assert.equal(fs.existsSync(jpg), false);
  s.clock.now += 1;
  assert.equal(s.cache.lookup(file), null);
});

test("the sweep keeps a thumbnail used within 7 days", async () => {
  const s = sweepSetup();
  const file = s.original("recent.png");
  await s.cache.refresh(file);
  const jpg = s.cache.lookup(file)!.file;
  s.clock.now = 6 * DAY_MS;
  await s.cache.sweep();
  assert.equal(fs.existsSync(jpg), true);
});

test("a look up counts as use, so a folder opened daily keeps its thumbnails", async () => {
  const s = sweepSetup();
  const file = s.original("daily.png");
  await s.cache.refresh(file);
  s.clock.now = 6 * DAY_MS;
  s.cache.lookup(file);
  s.clock.now = 12 * DAY_MS;
  await s.cache.sweep();
  assert.notEqual(s.cache.lookup(file), null);
});

test("the sweep removes the least recently used thumbnails until the cache is under 500 MB", async () => {
  const s = sweepSetup();
  const files = ["a.png", "b.png", "c.png"].map((name) => s.original(name));
  for (const [i, file] of files.entries()) {
    s.clock.now = i * 1000;
    await s.cache.refresh(file);
    // Sparse file: reports 300 MB without using the disk
    fs.truncateSync(s.cache.lookup(file)!.file, 300 * MB);
  }
  s.clock.now = 5000;
  await s.cache.sweep();
  assert.equal(s.cache.lookup(files[0]), null);
  assert.equal(s.cache.lookup(files[1]), null);
  assert.notEqual(s.cache.lookup(files[2]), null);
});

test("the sweep removes cache files the index doesn't know about", async () => {
  const s = sweepSetup();
  const file = s.original("known.png");
  await s.cache.refresh(file);
  const stray = path.join(s.cacheDir, "stray.jpg");
  fs.writeFileSync(stray, "x");
  await s.cache.sweep();
  assert.equal(fs.existsSync(stray), false);
  assert.notEqual(s.cache.lookup(file), null);
});

test("a reused thumbnail survives the sweep removing its source", async () => {
  const s = sweepSetup();
  const one = s.original("a.png", 10, path.join(s.contentDir, "one"));
  const two = s.original("b.png", 10, path.join(s.contentDir, "two"));
  await s.cache.refresh(one);
  await s.cache.refresh(two);
  s.clock.now = 7 * DAY_MS + 1;
  s.cache.lookup(two);
  await s.cache.sweep();
  assert.equal(s.cache.lookup(one), null);
  assert.deepEqual(fs.readFileSync(s.cache.lookup(two)!.file), JPEG);
});

test("the sweep keeps the index file", async () => {
  const s = sweepSetup();
  await s.cache.refresh(s.original("x.png"));
  s.cache.flush();
  await s.cache.sweep();
  assert.equal(fs.existsSync(path.join(s.cacheDir, "index.json")), true);
});

test("a replaced thumbnail gets a higher version even when the clock hasn't moved", async () => {
  const s = setup();
  const file = s.original("same-second.png", 10);
  const cache = s.open();
  await cache.refresh(file);
  const first = cache.lookup(file)!.version;
  s.touch(file, 20);
  await cache.refresh(file);
  assert.equal(cache.lookup(file)!.version, first + 1);
});

test("versions keep rising after a restart", async () => {
  const s = setup();
  const file = s.original("restart.png", 10);
  const first = s.open();
  await first.refresh(file);
  const before = first.lookup(file)!.version;
  first.flush();
  s.touch(file, 20);
  const second = s.open();
  await second.refresh(file);
  assert.ok(second.lookup(file)!.version > before);
});

test("the sweep keeps thumbnails made while it runs", async () => {
  const s = sweepSetup();
  const files = Array.from({ length: 20 }, (_, i) => s.original(`n${i}.png`));
  await Promise.all([
    s.cache.sweep(),
    ...files.map((file) => s.cache.refresh(file)),
  ]);
  for (const file of files) {
    const thumbnail = s.cache.lookup(file);
    assert.notEqual(thumbnail, null);
    assert.equal(fs.existsSync(thumbnail!.file), true);
  }
});
