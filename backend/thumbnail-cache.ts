import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// A cached thumbnail: the JPEG's path in the cache folder, and a number that changes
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
  // A JPEG of the original, about 480px on its longest edge. Rejects when it can't be made.
  makeThumbnail: (originalPath: string) => Promise<Buffer>;
  // Whether a made thumbnail is all black (allowing for compression noise) and so
  // not worth keeping. Without it every thumbnail is kept.
  isBlackFrame?: (originalPath: string, jpeg: Buffer) => boolean;
};

export type ThumbnailCache = {
  // The cached thumbnail, without touching the original, or null. Counts as use.
  lookup(originalPath: string): Thumbnail | null;
  // Compares the original's size and modified time with what its thumbnail was made from,
  // and makes a new thumbnail if they differ or there is none.
  refresh(originalPath: string): Promise<ThumbnailRefresh>;
  // Keeps a JPEG the page made (a frame of a video) as the original's thumbnail, stamped
  // with the original's current size and modified time.
  store(originalPath: string, jpeg: Buffer): Promise<ThumbnailRefresh>;
  // Writes the index now instead of after the short delay
  flush(): void;
};

// What a thumbnail was made from. A different size or modified time means a new original.
type Stamp = { size: number; mtimeMs: number };

type Entry = Stamp & { lastUsed: number; version: number };

const INDEX_FILE = "index.json";
const SAVE_DELAY_MS = 1000;

export function createThumbnailCache(deps: ThumbnailCacheDeps): ThumbnailCache {
  const { dir, now, makeThumbnail, isBlackFrame } = deps;
  const indexPath = path.join(dir, INDEX_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const entries = readIndex(indexPath);
  let saveTimer: NodeJS.Timeout | null = null;

  const thumbnailFile = (originalPath: string) =>
    path.join(
      dir,
      `${crypto.createHash("sha1").update(originalPath).digest("hex")}.jpg`,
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

  async function keep(originalPath: string, jpeg: Buffer): Promise<Thumbnail> {
    const { size, mtimeMs } = await fs.promises.stat(originalPath);
    await fs.promises.writeFile(thumbnailFile(originalPath), jpeg);
    const made: Entry = { size, mtimeMs, lastUsed: now(), version: now() };
    entries.set(originalPath, made);
    saveSoon();
    return use(originalPath, made);
  }

  async function store(
    originalPath: string,
    jpeg: Buffer,
  ): Promise<ThumbnailRefresh> {
    try {
      return { status: "new", thumbnail: await keep(originalPath, jpeg) };
    } catch {
      return { status: "failed" };
    }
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
      const jpeg = await makeThumbnail(originalPath);
      if (isBlackFrame?.(originalPath, jpeg)) {
        // The old thumbnail is of a different file, so it must not outlive this check
        entries.delete(originalPath);
        saveSoon();
        return { status: "black" };
      }
      return { status: "new", thumbnail: await keep(originalPath, jpeg) };
    } catch {
      return { status: "failed" };
    }
  }

  return { lookup, refresh, store, flush };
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
