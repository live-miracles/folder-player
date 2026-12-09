import assert from "node:assert/strict";
import test from "node:test";

import {
  clampRecentHeight,
  clampSidebarWidth,
  readCollapsedGroups,
  readConfigViewMode,
  readExpandedFolders,
  readPresetSettings,
  readSize,
  rememberExpanded,
  STORAGE_KEYS,
  toggleCollapsedGroup,
  writeText,
  type Store,
} from "./settings.js";

function fakeStore(values: Record<string, string> = {}): Store {
  const map = new Map(Object.entries(values));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
  };
}

const brokenStore: Store = {
  getItem: () => {
    throw new Error("storage unavailable");
  },
  setItem: () => {
    throw new Error("storage full");
  },
};

test("preset settings default to bus A, inputs not collapsed and no custom parent folder", () => {
  assert.deepEqual(readPresetSettings(fakeStore()), {
    enableBus: "A",
    collapseInputs: false,
    customParentFolder: "",
  });
});

test("saved preset settings are read back", () => {
  const store = fakeStore({
    enableBus: "",
    collapseInputs: "1",
    customParentFolder: "\\\\server\\media",
  });
  assert.deepEqual(readPresetSettings(store), {
    enableBus: "",
    collapseInputs: true,
    customParentFolder: "\\\\server\\media",
  });
});

test("an unknown bus falls back to bus A", () => {
  assert.equal(
    readPresetSettings(fakeStore({ enableBus: "Z" })).enableBus,
    "A",
  );
});

test("storage that can't be read or written gives the defaults without throwing", () => {
  assert.equal(readPresetSettings(brokenStore).enableBus, "A");
  assert.equal(readSize(brokenStore, STORAGE_KEYS.SIDEBAR_WIDTH), null);
  writeText(brokenStore, STORAGE_KEYS.ENABLE_BUS, "B");
});

test("a saved size must be a positive number", () => {
  assert.equal(
    readSize(fakeStore({ sidebarWidth: "320" }), "sidebarWidth"),
    320,
  );
  assert.equal(
    readSize(fakeStore({ sidebarWidth: "0" }), "sidebarWidth"),
    null,
  );
  assert.equal(
    readSize(fakeStore({ sidebarWidth: "wide" }), "sidebarWidth"),
    null,
  );
  assert.equal(readSize(fakeStore(), "sidebarWidth"), null);
});

test("the sidebar stays between 200 and 560px and leaves the editor 400px", () => {
  assert.equal(clampSidebarWidth(100, 1600), 200);
  assert.equal(clampSidebarWidth(900, 1600), 560);
  assert.equal(clampSidebarWidth(500, 800), 400);
  assert.equal(clampSidebarWidth(320.6, 1600), 321);
});

test("a window too narrow for both keeps the sidebar at its minimum", () => {
  assert.equal(clampSidebarWidth(300, 500), 200);
});

test("Recent folders keeps at least 90px and leaves the tree 300px", () => {
  assert.equal(clampRecentHeight(40, 800), 90);
  assert.equal(clampRecentHeight(700, 800), 500);
  assert.equal(clampRecentHeight(250, 800), 250);
});

test("collapsed groups ignore anything that is not a list of strings", () => {
  assert.deepEqual(
    readCollapsedGroups(fakeStore({ recentGroupsCollapsed: '["a", 3, "b"]' })),
    new Set(["a", "b"]),
  );
  assert.deepEqual(
    readCollapsedGroups(fakeStore({ recentGroupsCollapsed: '{"a":1}' })),
    new Set(),
  );
  assert.deepEqual(
    readCollapsedGroups(fakeStore({ recentGroupsCollapsed: "not json" })),
    new Set(),
  );
});

test("toggling a group collapses it, toggling again expands it", () => {
  const collapsed = toggleCollapsedGroup(new Set(["a"]), "b");
  assert.deepEqual(collapsed, new Set(["a", "b"]));
  assert.deepEqual(toggleCollapsedGroup(collapsed, "a"), new Set(["b"]));
});

test("expanded folders keep only lists of paths", () => {
  const saved = JSON.stringify({
    "e:\\show": ["E:\\Show\\Day 1", 7],
    "e:\\other": "E:\\Other",
    "e:\\empty": [],
  });
  assert.deepEqual(readExpandedFolders(fakeStore({ treeExpanded: saved })), {
    "e:\\show": ["E:\\Show\\Day 1"],
  });
  assert.deepEqual(readExpandedFolders(fakeStore({ treeExpanded: "[1]" })), {});
});

test("remembering a content folder's open folders moves it last", () => {
  const all = { a: ["A\\1"], b: ["B\\1"] };
  const next = rememberExpanded(all, "a", ["A\\2"]);
  assert.deepEqual(Object.keys(next), ["b", "a"]);
  assert.deepEqual(next.a, ["A\\2"]);
  assert.deepEqual(all, { a: ["A\\1"], b: ["B\\1"] });
});

test("a content folder with nothing open is forgotten", () => {
  assert.deepEqual(rememberExpanded({ a: ["A\\1"], b: ["B\\1"] }, "a", []), {
    b: ["B\\1"],
  });
});

test("only the 30 most recent content folders are remembered", () => {
  const all: Record<string, string[]> = {};
  for (let i = 0; i < 30; i++) all[`f${i}`] = [`F${i}`];
  const next = rememberExpanded(all, "new", ["NEW"]);
  assert.equal(Object.keys(next).length, 30);
  assert.equal(next.f0, undefined);
  assert.deepEqual(next.new, ["NEW"]);
});

test("at most 300 open folders are kept for one content folder", () => {
  const paths = Array.from({ length: 350 }, (_, i) => `P${i}`);
  assert.equal(rememberExpanded({}, "a", paths).a.length, 300);
});

test("the editor opens in preview unless list was chosen", () => {
  assert.equal(readConfigViewMode(fakeStore()), "preview");
  assert.equal(
    readConfigViewMode(fakeStore({ configViewMode: "list" })),
    "list",
  );
  assert.equal(
    readConfigViewMode(fakeStore({ configViewMode: "grid" })),
    "preview",
  );
});
