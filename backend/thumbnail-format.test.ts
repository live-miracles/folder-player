import assert from "node:assert/strict";
import test from "node:test";

import { type EncodableImage, encodeThumbnail } from "./thumbnail-format.js";

const PNG = Buffer.from("png-bytes");
const JPEG = Buffer.from("jpeg-bytes");

// Pixels in blue, green, red, alpha order
function image(...alphas: number[]): EncodableImage {
  return {
    toBitmap: () => Buffer.from(alphas.flatMap((alpha) => [9, 9, 9, alpha])),
    toPNG: () => PNG,
    toJPEG: () => JPEG,
  };
}

test("an opaque image is encoded as a JPEG", () => {
  assert.deepEqual(encodeThumbnail(image(255, 255, 255)), JPEG);
});

test("an image with one clear pixel is encoded as a PNG", () => {
  assert.deepEqual(encodeThumbnail(image(255, 0, 255)), PNG);
});

test("an image that is only partly see-through is encoded as a PNG", () => {
  assert.deepEqual(encodeThumbnail(image(255, 254)), PNG);
});
