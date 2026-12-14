import assert from "node:assert/strict";
import test from "node:test";

import { isBlackBitmap } from "./black-frame.js";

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
