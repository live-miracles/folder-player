import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { isBlackBitmap, isBlackThumbnail } from "./black-frame.js";

const pixels = (count: number, b: number, g: number, r: number) =>
  Buffer.concat(
    Array.from({ length: count }, () => Buffer.from([b, g, r, 255])),
  );

test("a frame of pure black is black", () => {
  assert.equal(isBlackBitmap(pixels(100, 0, 0, 0)), true);
});

test("a frame with compression noise is still black", () => {
  assert.equal(isBlackBitmap(pixels(100, 10, 10, 10)), true);
});

test("a mid-grey frame is not black", () => {
  assert.equal(isBlackBitmap(pixels(100, 128, 128, 128)), false);
});

test("a black frame with a bright logo covering a tenth of it is not black", () => {
  const frame = Buffer.concat([pixels(90, 0, 0, 0), pixels(10, 255, 255, 255)]);
  assert.equal(isBlackBitmap(frame), false);
});

test("a pure green frame is not black", () => {
  assert.equal(isBlackBitmap(pixels(100, 0, 255, 0)), false);
});

test("an empty frame is not black", () => {
  assert.equal(isBlackBitmap(Buffer.alloc(0)), false);
});

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "black-frame-"));
const original = (name: string) => {
  const file = path.join(folder, name);
  fs.writeFileSync(file, "x");
  return file;
};

test("a black video thumbnail is black", () => {
  assert.equal(
    isBlackThumbnail(original("clip.mp4"), () => pixels(100, 0, 0, 0)),
    true,
  );
});

test("a bright video thumbnail is not black", () => {
  assert.equal(
    isBlackThumbnail(original("clip.mp4"), () => pixels(100, 200, 200, 200)),
    false,
  );
});

test("a black image is kept, and its pixels are never read", () => {
  let read = false;
  const black = isBlackThumbnail(original("logo.png"), () => {
    read = true;
    return pixels(100, 0, 0, 0);
  });
  assert.equal(black, false);
  assert.equal(read, false);
});
