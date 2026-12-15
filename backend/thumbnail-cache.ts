import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// A cached thumbnail: the image file's path in the cache folder, and a number that changes
// whenever the thumbnail is replaced, so the page can tell a new picture from an old one.
export type Thumbnail = { file: string; version: number };

export type ThumbnailRefresh =
  | { status: "unchanged" }
  | { status: "new"; thumbnail: Thumbnail }
  // The Windows thumbnail is all black, so none is kept; the page should capture a frame
  // itself and hand it to store()
  | { status: "black" }
  | { status: "failed" };

export type ThumbnailCacheDeps = {
  // The folder the cache keeps its thumbnails and index in (never a content folder)
  dir: string;
  now: () => number;
  // A JPEG, or a PNG when the original has transparency, of the original, about 480px on
  // its longest edge. Rejects when it can't be made.
  makeThumbnail: (originalPath: string) => Promise<Buffer>;
  // Whether a made thumbnail is all black (allowing for compression noise) and so
  // not worth keeping
  isBlackFrame: (originalPath: string, image: Buffer) => boolean;
};

export type ThumbnailCache = {
  // The cached thumbnail, without touching the original, or null. Counts as use.
  lookup(originalPath: string): Thumbnail | null;
  // Compares the original's size and modified time with what its thumbnail was made from,
  // and makes a new thumbnail if they differ or there is none, unless another file with the
  // same size, modified time and extension already has one, which is copied.
  refresh(originalPath: string): Promise<ThumbnailRefresh>;
  // Keeps a JPEG the page made (a frame of a video) as the original's thumbnail, stamped
  // with the original's current size and modified time.
  store(originalPath: string, image: Buffer): Promise<ThumbnailRefresh>;
  // Writes the index now instead of after the short delay
  flush(): void;
  // Removes thumbnails unused for 7 days, then the least recently used until the cache is
  // under 500 MB, and deletes cache files the index doesn't know about.
  sweep(): Promise<void>;
};

// What a thumbnail was made from. A different size or modified time means a new original.
type Stamp = { size: number; mtimeMs: number };

type Entry = Stamp & { lastUsed: number; version: number };

const INDEX_FILE = "index.json";
const SAVE_DELAY_MS = 1000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_BYTES = 500 * 1024 * 1024;

export function createThumbnailCache(deps: ThumbnailCacheDeps): ThumbnailCache {
  const { dir, now, makeThumbnail, isBlackFrame } = deps;
  const indexPath = path.join(dir, INDEX_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const entries = readIndex(indexPath);
  let saveTimer: NodeJS.Timeout | null = null;
  // Versions only ever go up, even when the clock hasn't moved between two replacements
  let lastVersion = Math.max(0, ...[...entries.values()].map((e) => e.version));
  // Thumbnail files being written, which the sweep must not take for strays
  const writing = new Set<string>();

  // The extension says neither JPEG nor PNG: a thumbnail is either, and the page reads
  // the picture's type from its bytes. A cache of earlier versions' .jpg files is swept as strays.
  const thumbnailFile = (originalPath: string) =>
    path.join(
      dir,
      `${crypto.createHash("sha1").update(originalPath).digest("hex")}.thumb`,
    );

  function flush(): void {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    try {
      fs.writeFileSync(indexPath, JSON.stringify(Object.fromEntries(entries)));
    } catch (error) {
      console.warn("Could not save the thumbnail index:", error);
    }
  }

  function saveSoon(): void {
    if (saveTimer) return;
    saveTimer = setTimeout(flush, SAVE_DELAY_MS);
    saveTimer.unref();
  }

  function use(originalPath: string, entry: Entry): Thumbnail {
    entry.lastUsed = now();
    saveSoon();
    return { file: thumbnailFile(originalPath), version: entry.version };
  }

  function lookup(originalPath: string): Thumbnail | null {
    const entry = entries.get(originalPath);
    if (!entry || !fs.existsSync(thumbnailFile(originalPath))) return null;
    return use(originalPath, entry);
  }

  async function keep(originalPath: string, image: Buffer): Promise<Thumbnail> {
    const { size, mtimeMs } = await fs.promises.stat(originalPath);
    return keepFile(originalPath, { size, mtimeMs }, (file) =>
      fs.promises.writeFile(file, image),
    );
  }

  async function keepFile(
    originalPath: string,
    { size, mtimeMs }: Stamp,
    write: (file: string) => Promise<void>,
  ): Promise<Thumbnail> {
    const file = thumbnailFile(originalPath);
    writing.add(path.basename(file));
    try {
      await write(file);
      lastVersion = Math.max(now(), lastVersion + 1);
      const made: Entry = {
        size,
        mtimeMs,
        lastUsed: now(),
        version: lastVersion,
      };
      entries.set(originalPath, made);
      saveSoon();
      return use(originalPath, made);
    } finally {
      writing.delete(path.basename(file));
    }
  }

  async function store(
    originalPath: string,
    image: Buffer,
  ): Promise<ThumbnailRefresh> {
    try {
      return { status: "new", thumbnail: await keep(originalPath, image) };
    } catch {
      return { status: "failed" };
    }
  }

  // The same file kept in several folders under different names has the same size and
  // modified time, so a thumbnail already made for one serves the others. Returns the
  // path of that thumbnail, or null. The extension must match too, as a cheap guard
  // against two unrelated files that happen to share a size and time.
  function findTwin(originalPath: string, stamp: Stamp): string | null {
    const extension = path.extname(originalPath).toLowerCase();
    for (const [otherPath, entry] of entries) {
      if (
        otherPath === originalPath ||
        entry.size !== stamp.size ||
        entry.mtimeMs !== stamp.mtimeMs ||
        path.extname(otherPath).toLowerCase() !== extension
      ) {
        continue;
      }
      const file = thumbnailFile(otherPath);
      if (fs.existsSync(file)) return file;
    }
    return null;
  }

  async function refresh(originalPath: string): Promise<ThumbnailRefresh> {
    try {
      const { size, mtimeMs } = await fs.promises.stat(originalPath);
      const entry = entries.get(originalPath);
      if (
        entry?.size === size &&
        entry.mtimeMs === mtimeMs &&
        fs.existsSync(thumbnailFile(originalPath))
      ) {
        use(originalPath, entry);
        return { status: "unchanged" };
      }
      const twin = findTwin(originalPath, { size, mtimeMs });
      if (twin) {
        return {
          status: "new",
          thumbnail: await keepFile(originalPath, { size, mtimeMs }, (file) =>
            fs.promises.copyFile(twin, file),
          ),
        };
      }
      const image = await makeThumbnail(originalPath);
      if (isBlackFrame(originalPath, image)) {
        // The old thumbnail is of a different file, so it must not outlive this check
        entries.delete(originalPath);
        saveSoon();
        return { status: "black" };
      }
      return { status: "new", thumbnail: await keep(originalPath, image) };
    } catch {
      return { status: "failed" };
    }
  }

  // Thumbnails made while the sweep awaits the disk are not in its snapshot of the index,
  // so it removes a file only if the index still doesn't know it when it gets there.
  async function sweep(): Promise<void> {
    const snapshot = [...entries];
    const known = new Map<string, string>();
    for (const [originalPath] of snapshot) {
      known.set(path.basename(thumbnailFile(originalPath)), originalPath);
    }
    const isKnownNow = (name: string) => {
      for (const originalPath of entries.keys()) {
        if (path.basename(thumbnailFile(originalPath)) === name) return true;
      }
      return false;
    };
    const sizes = new Map<string, number>();
    for (const name of await fs.promises.readdir(dir)) {
      if (name === INDEX_FILE) continue;
      const originalPath = known.get(name);
      if (originalPath === undefined) {
        if (!writing.has(name) && !isKnownNow(name)) {
          await removeFile(path.join(dir, name));
        }
        continue;
      }
      try {
        sizes.set(
          originalPath,
          (await fs.promises.stat(path.join(dir, name))).size,
        );
      } catch {
        // Gone already; the entry is dropped below
      }
    }
    // An entry whose thumbnail is missing is of no use. One replaced since the snapshot
    // is a newer thumbnail and stays.
    for (const [originalPath, entry] of snapshot) {
      if (!sizes.has(originalPath) && entries.get(originalPath) === entry) {
        entries.delete(originalPath);
      }
    }
    const oldestFirst = snapshot
      .filter(([originalPath, entry]) => entries.get(originalPath) === entry)
      .sort(([, a], [, b]) => a.lastUsed - b.lastUsed);
    let total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
    for (const [originalPath, entry] of oldestFirst) {
      const expired = now() - entry.lastUsed > MAX_AGE_MS;
      if (!expired && total < MAX_CACHE_BYTES) break;
      if (entries.get(originalPath) !== entry) continue;
      total -= sizes.get(originalPath) ?? 0;
      entries.delete(originalPath);
      await removeFile(thumbnailFile(originalPath));
    }
    flush();
  }

  return { lookup, refresh, store, flush, sweep };
}

async function removeFile(file: string): Promise<void> {
  try {
    await fs.promises.rm(file, { force: true });
  } catch (error) {
    console.warn("Could not remove a cached thumbnail:", error);
  }
}

// A missing, unreadable or damaged index starts an empty cache
function readIndex(indexPath: string): Map<string, Entry> {
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, "utf8")) as unknown;
    const entries = new Map<string, Entry>();
    if (typeof parsed !== "object" || parsed === null) return entries;
    for (const [key, value] of Object.entries(parsed)) {
      if (isEntry(value)) entries.set(key, value);
    }
    return entries;
  } catch {
    return new Map();
  }
}

function isEntry(value: unknown): value is Entry {
  if (typeof value !== "object" || value === null) return false;
  const { size, mtimeMs, lastUsed, version } = value as Record<string, unknown>;
  return [size, mtimeMs, lastUsed, version].every(
    (field) => typeof field === "number",
  );
}
