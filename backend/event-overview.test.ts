import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { getFolderView } from "./config-api.js";
import { readEventOverview } from "./folder-reads.js";
import { createPresetFileRecursively } from "./preset-generator.js";
import { writeConfigFile } from "./write-config.test-helper.js";

// An event folder with a base preset and the files given for each folder in it. Folders listed
// in `playlists` get a config file. Removed after `run`.
async function withEvent(
  files: Record<string, string[]>,
  playlists: string[],
  run: (eventPath: string) => Promise<void>,
) {
  const eventPath = fs.mkdtempSync(path.join(os.tmpdir(), "event-overview-"));
  try {
    fs.writeFileSync(
      path.join(eventPath, "base.vmix"),
      "<Preset><State /></Preset>",
    );
    for (const [folder, names] of Object.entries(files)) {
      fs.mkdirSync(path.join(eventPath, folder), { recursive: true });
      for (const name of names)
        fs.writeFileSync(path.join(eventPath, folder, name), "");
    }
    for (const folder of playlists)
      writeConfigFile(path.join(eventPath, folder));
    await run(eventPath);
  } finally {
    fs.rmSync(eventPath, { recursive: true, force: true });
  }
}

const create = (folderPath: string) =>
  createPresetFileRecursively(folderPath, "", false, "", {
    trash: async () => {},
  });
const statusOf = (folderPath: string) => getFolderView(folderPath).presetStatus;

test("the overview lists every playlist below the folder in natural order with its counts", async () => {
  await withEvent(
    {
      "Day 10": ["1 Video.mp4"],
      "Day 2/Morning": ["1 Slide.png", "2 Music.mp3"],
      "Day 3": ["1 a.png", "1 b.png"],
      "Not a playlist": ["1 Video.mp4"],
    },
    ["Day 10", "Day 2/Morning", "Day 3"],
    async (eventPath) => {
      const overview = await readEventOverview(eventPath);
      assert.deepEqual(
        overview.map((p) => [p.name, p.items, p.errors, p.warnings]),
        [
          // The base preset is two folders up, which is too far
          ["Day 2 / Morning", 2, 1, 1],
          ["Day 3", 1, 1, 0],
          ["Day 10", 1, 0, 0],
        ],
      );
      assert.equal(overview[2].folder, path.join(eventPath, "Day 10"));
      assert.equal(overview[2].presetFile, null);
      assert.equal(overview[2].presetStatus, "none");
    },
  );
});

test("the overview of a folder with no playlists below it is empty", async () => {
  await withEvent({ Photos: ["1.jpg"] }, [], async (eventPath) => {
    assert.deepEqual(await readEventOverview(eventPath), []);
  });
});

test("an overview that is no longer needed can be stopped", async () => {
  await withEvent({}, [], async (eventPath) => {
    const controller = new AbortController();
    const read = readEventOverview(eventPath, controller.signal);
    controller.abort();
    await assert.rejects(read, /no longer needed/);
  });
});

test("a preset is current once created, also with the folder copied elsewhere", async () => {
  await withEvent({ Day: ["1 Video.mp4"] }, ["Day"], async (eventPath) => {
    const day = path.join(eventPath, "Day");
    await create(day);
    assert.equal(statusOf(day), "current");
    assert.equal(getFolderView(day).presetFile, path.join(day, "Day.vmix"));

    const copy = path.join(eventPath, "Copy", "Day");
    fs.cpSync(day, copy, { recursive: true });
    fs.copyFileSync(
      path.join(eventPath, "base.vmix"),
      path.join(eventPath, "Copy", "base.vmix"),
    );
    assert.equal(statusOf(copy), "current");
  });
});

test("a preset is outdated after a file, an option or the base preset changes", async () => {
  const changes: [string, (day: string) => void][] = [
    ["file", (day) => fs.writeFileSync(path.join(day, "2 New.png"), "")],
    [
      "option",
      (day) => {
        const file = path.join(day, "folder-player.vfp");
        const config = JSON.parse(fs.readFileSync(file, "utf-8"));
        config.items = [{ key: "1", loop: true }];
        fs.writeFileSync(file, JSON.stringify(config));
      },
    ],
    [
      "base preset",
      (day) =>
        fs.writeFileSync(
          path.join(day, "..", "base.vmix"),
          "<Preset><Input /><State /></Preset>",
        ),
    ],
  ];
  for (const [name, change] of changes) {
    await withEvent({ Day: ["1 Video.mp4"] }, ["Day"], async (eventPath) => {
      const day = path.join(eventPath, "Day");
      await create(day);
      change(day);
      assert.equal(statusOf(day), "outdated", name);
    });
  }
});

test("a preset made before fingerprints were saved has an unknown status", async () => {
  await withEvent(
    { Day: ["1 Video.mp4", "Day.vmix"] },
    ["Day"],
    async (eventPath) => {
      assert.equal(statusOf(path.join(eventPath, "Day")), "unknown");
    },
  );
});

test("a deleted preset counts as not created", async () => {
  await withEvent({ Day: ["1 Video.mp4"] }, ["Day"], async (eventPath) => {
    const day = path.join(eventPath, "Day");
    await create(day);
    fs.rmSync(path.join(day, "Day.vmix"));
    assert.equal(statusOf(day), "none");
  });
});
