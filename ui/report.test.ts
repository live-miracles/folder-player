import assert from "node:assert/strict";
import test from "node:test";

import {
  createdTitle,
  itemProblem,
  problemsText,
  summarizeReport,
} from "./report.js";
import type { Alert, PresetReport } from "./types.js";

const warning: Alert = { key: "3", type: "warning", msg: "No image." };
const error: Alert = { key: "", type: "error", msg: "No base preset." };

test("counts of zero are left out", () => {
  assert.equal(problemsText(0, 1), "1 warning");
  assert.equal(problemsText(2, 0), "2 errors");
  assert.equal(problemsText(1, 3), "1 error, 3 warnings");
});

test("a report with no alerts has no problems", () => {
  assert.deepEqual(summarizeReport([]), {
    level: "ok",
    text: "No problems found",
    detail: "",
  });
});

test("the status bar names the item of a warning", () => {
  assert.deepEqual(summarizeReport([warning]), {
    level: "warning",
    text: "1 warning",
    detail: "3: No image.",
  });
});

test("the status bar puts an error ahead of an earlier warning", () => {
  assert.deepEqual(summarizeReport([warning, error]), {
    level: "error",
    text: "1 error, 1 warning",
    detail: "No base preset.",
  });
});

test("an item is marked with its own problems and the worst level", () => {
  const other: Alert = { key: "3", type: "error", msg: "Two files." };
  assert.deepEqual(itemProblem([warning, error, other], "3"), {
    level: "error",
    text: "No image.\nTwo files.",
  });
  assert.equal(itemProblem([warning, error], "1"), null);
});

const report = (presetFile: string | null, playlist = true): PresetReport => ({
  folder: "D:\\Day",
  baseFile: null,
  alerts: [],
  playlist,
  presetFile,
});

test("the result title counts the presets that were written", () => {
  assert.equal(createdTitle([report("a.vmix")]), "Preset created");
  assert.equal(
    createdTitle([report(null, false), report("a.vmix"), report("b.vmix")]),
    "Created 2 presets",
  );
  assert.equal(
    createdTitle([report("a.vmix"), report(null)]),
    "Created 1 of 2 presets",
  );
  assert.equal(createdTitle([report(null)]), "No preset created");
});
