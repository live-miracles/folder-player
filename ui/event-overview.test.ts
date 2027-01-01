import assert from "node:assert/strict";
import test from "node:test";

import { summarizeEvent } from "./event-overview.js";
import type { PlaylistSummary } from "./types.js";

const ready: PlaylistSummary = {
  folder: "D:\\Event\\Day 1",
  name: "Day 1",
  items: 4,
  errors: 0,
  warnings: 0,
  presetFile: "D:\\Event\\Day 1\\Day 1.vmix",
  presetStatus: "current",
  failure: null,
};

test("an event with nothing to do shows only how many playlists it has", () => {
  assert.deepEqual(summarizeEvent([ready, ready]), ["2 playlists"]);
});

test("an event adds up the problems and the presets that need creating", () => {
  assert.deepEqual(
    summarizeEvent([
      { ...ready, errors: 1, warnings: 2 },
      { ...ready, warnings: 1, presetStatus: "outdated" },
      { ...ready, presetFile: null, presetStatus: "none" },
    ]),
    [
      "3 playlists",
      "1 error, 3 warnings",
      "1 preset not created",
      "1 preset out of date",
    ],
  );
});

test("a playlist that can't be read is not counted as missing its preset", () => {
  assert.deepEqual(
    summarizeEvent([{ ...ready, presetStatus: "none", failure: "No access" }]),
    ["1 playlist", "1 can't be read"],
  );
});
