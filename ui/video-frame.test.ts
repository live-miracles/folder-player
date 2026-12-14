import assert from "node:assert/strict";
import test from "node:test";

import {
  findNonBlackFrame,
  isBlackRgba,
  scaledHeight,
  THUMBNAIL_WIDTH,
} from "./video-frame.js";

// A video whose frame is black at every time except the listed ones
function fakeVideo(duration: number, brightAt: number[]) {
  const seeks: number[] = [];
  let at = 0;
  return {
    seeks,
    video: {
      duration,
      isBlack: () => !brightAt.includes(at),
      seekTo: (seconds: number) => {
        seeks.push(seconds);
        at = seconds;
        return Promise.resolve();
      },
    },
  };
}

test("a first frame that isn't black is used without seeking", async () => {
  const { video, seeks } = fakeVideo(60, [0]);
  assert.equal(await findNonBlackFrame(video), true);
  assert.deepEqual(seeks, []);
});

test("a black first frame falls back to 2 seconds in", async () => {
  const { video, seeks } = fakeVideo(60, [2]);
  assert.equal(await findNonBlackFrame(video), true);
  assert.deepEqual(seeks, [2]);
});

test("a black first frame and 2 seconds fall back to 5 seconds in", async () => {
  const { video, seeks } = fakeVideo(60, [5]);
  assert.equal(await findNonBlackFrame(video), true);
  assert.deepEqual(seeks, [2, 5]);
});

test("a video black at 0, 2 and 5 seconds has no usable frame", async () => {
  const { video, seeks } = fakeVideo(60, []);
  assert.equal(await findNonBlackFrame(video), false);
  assert.deepEqual(seeks, [2, 5]);
});

test("a black video of 2 seconds or less has no usable frame and isn't seeked", async () => {
  const { video, seeks } = fakeVideo(2, []);
  assert.equal(await findNonBlackFrame(video), false);
  assert.deepEqual(seeks, []);
});

test("a black video of 4 seconds is only looked at 2 seconds in", async () => {
  const { video, seeks } = fakeVideo(4, []);
  assert.equal(await findNonBlackFrame(video), false);
  assert.deepEqual(seeks, [2]);
});

test("a video of unknown length has no usable frame when its first is black", async () => {
  const { video } = fakeVideo(Number.NaN, [2]);
  assert.equal(await findNonBlackFrame(video), false);
});

test("the capture height keeps the video's proportions", () => {
  assert.equal(THUMBNAIL_WIDTH, 480);
  assert.equal(scaledHeight(1920, 1080, 480), 270);
});

test("the capture height is never under 1 pixel", () => {
  assert.equal(scaledHeight(10000, 1, 480), 1);
});

test("canvas pixels of pure black are black", () => {
  assert.equal(isBlackRgba(new Uint8ClampedArray(400).fill(0)), true);
});

test("canvas pixels that are mostly red are not black", () => {
  const data = new Uint8ClampedArray(400);
  for (let i = 0; i < data.length; i += 4) data[i] = 255;
  assert.equal(isBlackRgba(data), false);
});
