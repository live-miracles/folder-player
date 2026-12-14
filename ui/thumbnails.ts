import type { FolderPlayerApi, Thumbnail, ThumbnailRefresh } from "./types.js";

// A place a thumbnail goes, for one original file
export type ThumbnailSlot = {
  path: string;
  show: (thumbnail: Thumbnail) => void;
  // Called when there is no thumbnail to show and none can be made
  fail: () => void;
  // For a video: a JPEG data URL of a frame the page picks itself, used when the Windows
  // thumbnail was all black. Null when no frame can be read.
  captureFrame?: () => Promise<string | null>;
};

type ThumbnailApi = Pick<
  FolderPlayerApi,
  "getCachedThumbnails" | "refreshThumbnail" | "storeThumbnail"
>;

// Refreshes go to the main process a few at a time, so a big folder doesn't queue
// hundreds of stats on a network share at once.
const REFRESHES_AT_ONCE = 4;

// Every fill in the page shares these, so scrolling past many folders can't pile up
// hundreds of thumbnail jobs and freeze the window. Capturing a frame opens the whole
// video, so only one at a time.
export const refreshGate = createGate(REFRESHES_AT_ONCE);
const captureGate = createGate(1);

// Runs jobs at most `limit` at a time. The newest ask goes first, so tiles just scrolled to
// aren't stuck behind ones scrolled past.
export function createGate(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(job: () => Promise<T>): Promise<T> {
    if (running >= limit) await new Promise<void>((go) => waiting.push(go));
    running++;
    try {
      return await job();
    } finally {
      running--;
      waiting.pop()?.();
    }
  };
}

// Shows cached thumbnails at once, then checks each original in the background and swaps
// in a new thumbnail where the file changed or none was cached. Stops drawing as soon as
// the slots are no longer on screen.
export async function fillThumbnails(
  slots: ThumbnailSlot[],
  api: ThumbnailApi,
  isStillShown: () => boolean,
): Promise<void> {
  if (slots.length === 0) return;
  let cached: Record<string, Thumbnail> = {};
  try {
    cached = await api.getCachedThumbnails(slots.map((slot) => slot.path));
  } catch {
    // Without the cache every slot is refreshed as a miss
  }
  if (!isStillShown()) return;
  for (const slot of slots) {
    const hit = cached[slot.path];
    if (hit) slot.show(hit);
  }

  const queue = [...slots];
  const showCapturedFrame = async (slot: ThumbnailSlot) => {
    const frame = isStillShown()
      ? await captureGate(async () =>
          isStillShown() ? ((await slot.captureFrame?.()) ?? null) : null,
        ).catch(() => null)
      : null;
    const stored = frame
      ? await api
          .storeThumbnail(slot.path, frame)
          .catch((): ThumbnailRefresh => ({ status: "failed" }))
      : null;
    if (!isStillShown()) return;
    if (stored?.status === "new") slot.show(stored.thumbnail);
    else slot.fail();
  };
  const worker = async () => {
    for (let slot = queue.shift(); slot; slot = queue.shift()) {
      const result = await refreshGate(async () =>
        isStillShown()
          ? api
              .refreshThumbnail(slot.path)
              .catch((): ThumbnailRefresh => ({ status: "failed" }))
          : { status: "unchanged" as const },
      );
      if (!isStillShown()) return;
      if (result.status === "new") slot.show(result.thumbnail);
      else if (result.status === "black") await showCapturedFrame(slot);
      else if (result.status === "failed" && !cached[slot.path]) slot.fail();
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(REFRESHES_AT_ONCE, queue.length) }, worker),
  );
}
