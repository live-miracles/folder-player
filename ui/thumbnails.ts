import type { Thumbnail, ThumbnailRefresh } from "./types.js";

// A place a thumbnail goes, for one original file
export type ThumbnailSlot = {
  path: string;
  show: (thumbnail: Thumbnail) => void;
  // Called when there is no thumbnail to show and none can be made
  fail: () => void;
};

type ThumbnailApi = {
  getCachedThumbnails: (paths: string[]) => Promise<Record<string, Thumbnail>>;
  refreshThumbnail: (path: string) => Promise<ThumbnailRefresh>;
};

// Refreshes go to the main process a few at a time, so a big folder doesn't queue
// hundreds of stats on a network share at once.
const REFRESHES_AT_ONCE = 4;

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
  const worker = async () => {
    for (let slot = queue.shift(); slot; slot = queue.shift()) {
      const result = await api
        .refreshThumbnail(slot.path)
        .catch((): ThumbnailRefresh => ({ status: "failed" }));
      if (!isStillShown()) return;
      if (result.status === "new") slot.show(result.thumbnail);
      else if (result.status === "failed" && !cached[slot.path]) slot.fail();
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(REFRESHES_AT_ONCE, queue.length) }, worker),
  );
}
