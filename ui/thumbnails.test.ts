import assert from "node:assert/strict";
import test from "node:test";

import { fillThumbnails, type ThumbnailSlot } from "./thumbnails.js";
import type { Thumbnail, ThumbnailRefresh } from "./types.js";

const thumb = (name: string, version = 1): Thumbnail => ({
  file: `cache/${name}.jpg`,
  version,
});

function slot(path: string, log: string[]): ThumbnailSlot {
  return {
    path,
    show: (t) => log.push(`show ${path} ${t.file} v${t.version}`),
    fail: () => log.push(`fail ${path}`),
  };
}

function fakeApi(
  cached: Record<string, Thumbnail>,
  refreshed: Record<string, ThumbnailRefresh>,
  calls: string[] = [],
  stored: Record<string, ThumbnailRefresh> = {},
) {
  return {
    storeThumbnail: (path: string, frame: string) => {
      calls.push(`store ${path} ${frame}`);
      return Promise.resolve(stored[path] ?? { status: "failed" as const });
    },
    getCachedThumbnails: (paths: string[]) => {
      calls.push(`lookup ${paths.join(",")}`);
      return Promise.resolve(cached);
    },
    refreshThumbnail: (path: string) => {
      calls.push(`refresh ${path}`);
      return Promise.resolve(refreshed[path] ?? { status: "failed" as const });
    },
  };
}

test("cached thumbnails are shown from one lookup for every slot", async () => {
  const log: string[] = [];
  const calls: string[] = [];
  await fillThumbnails(
    [slot("a.jpg", log), slot("b.jpg", log)],
    fakeApi(
      { "a.jpg": thumb("a"), "b.jpg": thumb("b") },
      { "a.jpg": { status: "unchanged" }, "b.jpg": { status: "unchanged" } },
      calls,
    ),
    () => true,
  );
  assert.deepEqual(log, [
    "show a.jpg cache/a.jpg v1",
    "show b.jpg cache/b.jpg v1",
  ]);
  assert.equal(calls.filter((c) => c.startsWith("lookup")).length, 1);
});

test("a changed file swaps its new thumbnail in", async () => {
  const log: string[] = [];
  await fillThumbnails(
    [slot("a.jpg", log)],
    fakeApi(
      { "a.jpg": thumb("a", 1) },
      { "a.jpg": { status: "new", thumbnail: thumb("a", 2) } },
    ),
    () => true,
  );
  assert.deepEqual(log, [
    "show a.jpg cache/a.jpg v1",
    "show a.jpg cache/a.jpg v2",
  ]);
});

test("a miss shows the thumbnail once it is made", async () => {
  const log: string[] = [];
  await fillThumbnails(
    [slot("a.jpg", log)],
    fakeApi({}, { "a.jpg": { status: "new", thumbnail: thumb("a") } }),
    () => true,
  );
  assert.deepEqual(log, ["show a.jpg cache/a.jpg v1"]);
});

test("a miss that can't be made fails the slot", async () => {
  const log: string[] = [];
  await fillThumbnails([slot("a.jpg", log)], fakeApi({}, {}), () => true);
  assert.deepEqual(log, ["fail a.jpg"]);
});

test("a failed refresh keeps the cached thumbnail", async () => {
  const log: string[] = [];
  await fillThumbnails(
    [slot("a.jpg", log)],
    fakeApi({ "a.jpg": thumb("a") }, {}),
    () => true,
  );
  assert.deepEqual(log, ["show a.jpg cache/a.jpg v1"]);
});

test("nothing is drawn once the folder is no longer shown", async () => {
  const log: string[] = [];
  await fillThumbnails(
    [slot("a.jpg", log)],
    fakeApi({ "a.jpg": thumb("a") }, {}),
    () => false,
  );
  assert.deepEqual(log, []);
});

test("a black Windows frame is replaced by the captured frame, which is stored and shown", async () => {
  const log: string[] = [];
  const calls: string[] = [];
  const video: ThumbnailSlot = {
    ...slot("a.mp4", log),
    captureFrame: () => Promise.resolve("data:image/jpeg;base64,AAAA"),
  };
  await fillThumbnails(
    [video],
    fakeApi({}, { "a.mp4": { status: "black" } }, calls, {
      "a.mp4": { status: "new", thumbnail: thumb("a") },
    }),
    () => true,
  );
  assert.deepEqual(calls.slice(-1), [
    "store a.mp4 data:image/jpeg;base64,AAAA",
  ]);
  assert.deepEqual(log, ["show a.mp4 cache/a.jpg v1"]);
});

test("a black frame that can't be captured fails the slot", async () => {
  const log: string[] = [];
  const video: ThumbnailSlot = {
    ...slot("a.mp4", log),
    captureFrame: () => Promise.resolve(null),
  };
  await fillThumbnails(
    [video],
    fakeApi({}, { "a.mp4": { status: "black" } }),
    () => true,
  );
  assert.deepEqual(log, ["fail a.mp4"]);
});
