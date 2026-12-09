import assert from "node:assert/strict";
import test from "node:test";

import {
  applyEdits,
  canSave,
  isEdited,
  type EditedConfig,
} from "./edited-config.js";

const item = {
  types: ["Video"],
  cam: false,
  mic: false,
  loop: false,
  volume: 100,
  seconds: 10,
};

const loaded: EditedConfig = [
  ["1", item],
  ["2", { ...item, types: ["Photos"] }],
];

test("with no fields on the page the loaded config comes back unchanged", () => {
  assert.deepEqual(applyEdits(loaded, [], []), loaded);
});

test("switches set cam, mic and loop of their key", () => {
  const edited = applyEdits(
    loaded,
    [],
    [
      { key: "1", name: "cam", checked: true, value: "on" },
      { key: "1", name: "loop", checked: true, value: "on" },
      { key: "2", name: "mic", checked: true, value: "on" },
    ],
  );
  assert.deepEqual(edited, [
    ["1", { ...item, cam: true, loop: true }],
    ["2", { ...item, types: ["Photos"], mic: true }],
  ]);
});

test("the volume and seconds fields are read as whole numbers", () => {
  const edited = applyEdits(
    loaded,
    [],
    [
      { key: "1", name: "%", checked: false, value: "150" },
      { key: "2", name: "s", checked: false, value: "7.9" },
    ],
  );
  assert.equal(edited[0][1].volume, 150);
  assert.equal(edited[1][1].seconds, 7);
});

test("an emptied number field becomes NaN", () => {
  const edited = applyEdits(
    loaded,
    [],
    [{ key: "1", name: "%", checked: false, value: "" }],
  );
  assert.ok(Number.isNaN(edited[0][1].volume));
});

test("the types a key shows on the page replace the loaded ones", () => {
  const edited = applyEdits(
    loaded,
    [
      { key: "1", type: "AudioFile" },
      { key: "1", type: "Image" },
    ],
    [],
  );
  assert.deepEqual(edited[0][1].types, ["AudioFile", "Image"]);
  assert.deepEqual(edited[1][1].types, ["Photos"]);
});

test("fields and types of a key that isn't loaded are ignored", () => {
  const edited = applyEdits(
    loaded,
    [{ key: "9", type: "Video" }],
    [{ key: "9", name: "cam", checked: true, value: "on" }],
  );
  assert.deepEqual(edited, loaded);
});

test("applying edits leaves the loaded config as it was", () => {
  applyEdits(
    loaded,
    [{ key: "1", type: "Image" }],
    [{ key: "1", name: "cam", checked: true, value: "on" }],
  );
  assert.deepEqual(loaded[0][1], item);
});

test("an emptied field counts as an edit", () => {
  const edited = applyEdits(
    loaded,
    [],
    [{ key: "1", name: "%", checked: false, value: "" }],
  );
  assert.equal(isEdited(edited, loaded), true);
  assert.equal(isEdited(applyEdits(loaded, [], []), loaded), false);
});

test("a playlist with a config file can be saved only when edited", () => {
  const playlist = { hasConfig: true, isContainer: false };
  assert.equal(canSave(playlist, false), false);
  assert.equal(canSave(playlist, true), true);
});

test("a playlist with no config file yet can be saved to create one", () => {
  assert.equal(canSave({ hasConfig: false, isContainer: false }, false), true);
});

test("a container with no edits can't be saved", () => {
  assert.equal(canSave({ hasConfig: false, isContainer: true }, false), false);
});
