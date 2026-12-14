import assert from "node:assert/strict";
import { test } from "node:test";

import { createThumbnailMaker, type Helper } from "./thumbnail-maker.js";

function fakeHelpers() {
  const started: { kill: () => void; finish: (path: string) => void }[] = [];
  const running: string[] = [];
  const pending = new Map<string, (jpeg: Buffer) => void>();
  let killed = 0;
  const start = (): Helper => {
    const helper: Helper = {
      make: (path) =>
        new Promise((resolve) => {
          running.push(path);
          pending.set(path, resolve);
        }),
      kill: () => killed++,
    };
    started.push({ kill: () => helper.kill(), finish: () => {} });
    return helper;
  };
  return {
    start,
    running,
    startedCount: () => started.length,
    killed: () => killed,
    finish: (path: string) => pending.get(path)?.(Buffer.from(path)),
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("only the set number of thumbnails are made at once, the rest wait their turn", async () => {
  const fake = fakeHelpers();
  const maker = createThumbnailMaker({
    start: fake.start,
    helpers: 2,
    timeoutMs: 1000,
  });
  const results = ["a", "b", "c"].map((name) => maker.make(name, 480));
  await tick();
  assert.deepEqual(fake.running, ["a", "b"]);
  fake.finish("a");
  assert.equal((await results[0]).toString(), "a");
  await tick();
  assert.deepEqual(fake.running, ["a", "b", "c"]);
  assert.equal(fake.startedCount(), 2);
  fake.finish("b");
  fake.finish("c");
  await Promise.all(results);
  maker.stop();
});

test("a thumbnail that takes too long fails and its helper is replaced", async () => {
  const fake = fakeHelpers();
  const maker = createThumbnailMaker({
    start: fake.start,
    helpers: 1,
    timeoutMs: 10,
  });
  await assert.rejects(maker.make("slow", 480), /took too long/);
  assert.equal(fake.killed(), 1);
  const next = maker.make("next", 480);
  await tick();
  assert.equal(fake.startedCount(), 2);
  fake.finish("next");
  assert.equal((await next).toString(), "next");
  maker.stop();
});

test("a failed thumbnail is tried again, and fails only after the last try", async () => {
  let calls = 0;
  const flaky: Helper = {
    make: () =>
      ++calls < 3
        ? Promise.reject(new Error("transient"))
        : Promise.resolve(Buffer.from("ok")),
    kill: () => {},
  };
  const maker = createThumbnailMaker({
    start: () => flaky,
    helpers: 1,
    timeoutMs: 1000,
  });
  assert.equal((await maker.make("a", 480)).toString(), "ok");
  assert.equal(calls, 3);

  calls = -10;
  await assert.rejects(maker.make("b", 480), /transient/);
  assert.equal(calls, -7);
  maker.stop();
});
