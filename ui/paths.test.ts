import assert from "node:assert/strict";
import test from "node:test";

import {
  baseName,
  chooseContentFolder,
  isInside,
  pathFromRoot,
  relativeTitle,
  shortLocation,
  shortFileLabel,
} from "./paths.js";

test("isInside is true for the folder itself and for folders below it, ignoring case", () => {
  assert.equal(isInside("E:\\Event", "e:\\event\\"), true);
  assert.equal(isInside("E:\\Event\\Day 1\\Morning", "E:\\Event"), true);
  assert.equal(isInside("E:\\Eventual\\Day 1", "E:\\Event"), false);
  assert.equal(isInside("D:\\Event", "E:\\Event"), false);
});

test("isInside works for folders on a network share", () => {
  const root = "\\\\192.168.99.125\\Dristhi_Share\\IPA to Live Stream";

  assert.equal(
    isInside(root + "\\July 17-21\\IE Step 7 English v002\\Day 3", root),
    true,
  );
  assert.equal(
    isInside("\\\\192.168.99.125\\Dristhi_Share\\Live Stream", root),
    false,
  );
});

test("pathFromRoot lists the folders to open, from the content folder down to the folder", () => {
  assert.deepEqual(pathFromRoot("E:\\Event\\", "E:\\Event\\Day 1\\Morning"), [
    "E:\\Event",
    "E:\\Event\\Day 1",
    "E:\\Event\\Day 1\\Morning",
  ]);
  assert.deepEqual(pathFromRoot("E:\\Event", "E:\\Event"), ["E:\\Event"]);
  assert.deepEqual(pathFromRoot("E:\\Event", "D:\\Elsewhere"), []);
  assert.deepEqual(
    pathFromRoot("\\\\host\\share\\Event", "\\\\host\\share\\Event\\Day 1"),
    ["\\\\host\\share\\Event", "\\\\host\\share\\Event\\Day 1"],
  );
});

test("shortLocation keeps the drive or share and the last folder of a long path", () => {
  assert.equal(shortLocation("E:\\Event\\Day 1"), "E:\\Event");
  assert.equal(
    shortLocation("E:\\Data\\Step 7\\IE Step 7 English v002"),
    "E:\\Data\\Step 7",
  );
  assert.equal(
    shortLocation("E:\\Data\\Webinars\\Archive\\2026\\Shambhavi QnA"),
    "E:\\…\\2026",
  );
  assert.equal(
    shortLocation(
      "\\\\192.168.99.125\\Dristhi_Share\\IPA to Live Stream\\July 17-21 Step 7\\Event\\IE Step 7 English v002",
    ),
    "\\\\192.168.99.125\\Dristhi_Share\\…\\Event",
  );
  // Up to two folders after the share are kept whole
  assert.equal(
    shortLocation(
      "\\\\192.168.99.125\\Dristhi_Share\\IPA to Live Stream\\July 17-21 Step 7\\IE Step 7 English v002",
    ),
    "\\\\192.168.99.125\\Dristhi_Share\\IPA to Live Stream\\July 17-21 Step 7",
  );
  assert.equal(shortLocation("\\\\host\\share\\Event"), "\\\\host\\share");
  assert.equal(shortLocation("E:\\"), null);
});

test("relativeTitle shows the path below the content folder, or the folder name", () => {
  assert.equal(
    relativeTitle("E:\\Event", "E:\\Event\\Day 1\\Morning"),
    "Day 1 / Morning",
  );
  assert.equal(relativeTitle("E:\\Event", "E:\\Event"), "Event");
  assert.equal(relativeTitle("E:\\Event", "D:\\Other\\Intro"), "Intro");
  assert.equal(baseName("E:\\Event\\"), "Event");
});

test("chooseContentFolder opens the folder holding a playlist base preset when it is near", () => {
  const day = "\\\\host\\share\\Event\\Day 3";

  // Base preset in the folder the day is in: the event is the content folder
  assert.equal(
    chooseContentFolder(day, {
      hasConfig: true,
      baseFile: "\\\\host\\share\\Event\\base.vmix",
    }),
    "\\\\host\\share\\Event",
  );
  // Base preset in the playlist itself: a standalone playlist
  assert.equal(
    chooseContentFolder("E:\\Webinar\\", {
      hasConfig: true,
      baseFile: "E:\\Webinar\\base.vmix",
    }),
    "E:\\Webinar",
  );
});

test("chooseContentFolder keeps the folder itself when it is not a playlist or has no near base", () => {
  assert.equal(
    chooseContentFolder("E:\\Event", {
      hasConfig: false,
      baseFile: "E:\\base.vmix",
    }),
    "E:\\Event",
  );
  assert.equal(
    chooseContentFolder("E:\\Event\\Day 1", {
      hasConfig: true,
      baseFile: null,
    }),
    "E:\\Event\\Day 1",
  );
  // A base preset two levels up is not near
  assert.equal(
    chooseContentFolder("E:\\Data\\Event\\Day 1", {
      hasConfig: true,
      baseFile: "E:\\Data\\base.vmix",
    }),
    "E:\\Data\\Event\\Day 1",
  );
});

test("a file label is its name and the folder it is in", () => {
  assert.equal(
    shortFileLabel("D:\\Events\\Summit\\base.vmix"),
    "base.vmix · Summit",
  );
  assert.equal(shortFileLabel("D:\\base.vmix"), "base.vmix");
});
