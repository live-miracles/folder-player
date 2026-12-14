import assert from "node:assert/strict";
import test from "node:test";

import { failOpening, finishOpening, startOpening } from "./opening.js";

const none = { contentFolder: "", provisionalRoot: "" };
const inEvent = { contentFolder: "E:\\Event", provisionalRoot: "" };

test("a folder outside the content folder is shown as the root at once", () => {
  assert.deepEqual(startOpening(inEvent, "F:\\Other\\Day 1"), {
    showAsRoot: true,
    provisionalRoot: "F:\\Other\\Day 1",
  });
});

test("the first folder opened is shown as the root at once", () => {
  assert.deepEqual(startOpening(none, "E:\\Event\\Day 1"), {
    showAsRoot: true,
    provisionalRoot: "E:\\Event\\Day 1",
  });
});

test("a folder inside the content folder is only selected", () => {
  assert.deepEqual(startOpening(inEvent, "e:\\event\\Day 2"), {
    showAsRoot: false,
    provisionalRoot: "",
  });
});

test("the root moves to the base preset's folder when the read finishes", () => {
  const result = finishOpening(
    { contentFolder: "E:\\Event\\Day 3", provisionalRoot: "E:\\Event\\Day 3" },
    "E:\\Event\\Day 3",
    { hasConfig: true, baseFile: "E:\\Event\\base.vmix" },
  );
  assert.deepEqual(result, {
    contentFolder: "E:\\Event",
    rootChanged: true,
    isPlaylist: false,
    recordRecent: true,
    provisionalRoot: "",
  });
});

test("the root stays when the base preset is in the opened folder", () => {
  const result = finishOpening(
    { contentFolder: "E:\\Event\\Day 3", provisionalRoot: "E:\\Event\\Day 3" },
    "E:\\Event\\Day 3",
    { hasConfig: true, baseFile: "E:\\Event\\Day 3\\base.vmix" },
  );
  assert.deepEqual(result, {
    contentFolder: "E:\\Event\\Day 3",
    rootChanged: false,
    isPlaylist: false,
    recordRecent: true,
    provisionalRoot: "",
  });
});

test("a folder opened inside the content folder keeps the root and adds no recent entry", () => {
  const result = finishOpening(inEvent, "E:\\Event\\Day 2", {
    hasConfig: true,
    baseFile: "E:\\Event\\Day 2\\base.vmix",
  });
  assert.deepEqual(result, {
    contentFolder: "E:\\Event",
    rootChanged: false,
    isPlaylist: false,
    recordRecent: false,
    provisionalRoot: "",
  });
});

test("a folder opened with no content folder yet becomes the root and a playlist root", () => {
  const result = finishOpening(none, "E:\\Event\\Day 1", {
    hasConfig: true,
    baseFile: null,
  });
  assert.deepEqual(result, {
    contentFolder: "E:\\Event\\Day 1",
    rootChanged: true,
    isPlaylist: true,
    recordRecent: true,
    provisionalRoot: "",
  });
});

test("a click inside a provisional root while loading still records the recent entry", () => {
  const afterFirstClick = startOpening(inEvent, "F:\\Show");
  const loading = {
    contentFolder: "F:\\Show",
    provisionalRoot: afterFirstClick.provisionalRoot,
  };
  const secondClick = startOpening(loading, "F:\\Show\\Day 1");
  assert.deepEqual(secondClick, {
    showAsRoot: false,
    provisionalRoot: "F:\\Show",
  });

  const result = finishOpening(
    { contentFolder: "F:\\Show", provisionalRoot: secondClick.provisionalRoot },
    "F:\\Show\\Day 1",
    { hasConfig: true, baseFile: "F:\\Show\\Day 1\\base.vmix" },
  );
  assert.deepEqual(result, {
    contentFolder: "F:\\Show",
    rootChanged: false,
    isPlaylist: false,
    recordRecent: true,
    provisionalRoot: "",
  });
});

test("a failed read restores the previous content folder", () => {
  assert.deepEqual(
    failOpening(
      { contentFolder: "F:\\Show", provisionalRoot: "F:\\Show" },
      "E:\\Event",
    ),
    { restoreRoot: "E:\\Event", provisionalRoot: "" },
  );
});

test("a failed read of a folder inside the content folder restores nothing", () => {
  assert.deepEqual(failOpening(inEvent, "E:\\Event"), {
    restoreRoot: null,
    provisionalRoot: "",
  });
});
