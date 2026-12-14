// Keep in step with THUMBNAIL_SIZE in backend/main.ts (the projects compile separately)
export const THUMBNAIL_WIDTH = 480;

const FIRST_FALLBACK_SECONDS = 2;
const SECOND_FALLBACK_SECONDS = 5;
// Keep the black thresholds in step with backend/black-frame.ts
const BLACK_LUMA_THRESHOLD = 18;
const BLACK_PIXEL_SHARE = 0.96;

// The height of a frame scaled to the given width, never under 1 pixel
export function scaledHeight(
  videoWidth: number,
  videoHeight: number,
  width: number,
): number {
  return Math.max(1, Math.round((videoHeight / videoWidth) * width));
}

// Whether a frame is all black, given its pixels as a canvas's `getImageData` returns
// them: 4 bytes per pixel in red, green, blue, alpha order.
export function isBlackRgba(data: ArrayLike<number>): boolean {
  const pixels = data.length / 4;
  if (pixels === 0) return false;
  let black = 0;
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    if (luma <= BLACK_LUMA_THRESHOLD) black++;
  }
  return black / pixels >= BLACK_PIXEL_SHARE;
}

export type SeekableVideo = {
  duration: number;
  isBlack: () => boolean;
  seekTo: (seconds: number) => Promise<void>;
};

// Looks for a frame that isn't black: the one the video is on, then the one at 2s, then
// the one at 5s (each only if the video is longer than that). Leaves the video on the
// frame it found and gives true. Gives false when every frame looked at is black, or the
// video is too short to look further; the caller then shows the icon instead of a black
// thumbnail that would look real.
export async function findNonBlackFrame(
  video: SeekableVideo,
): Promise<boolean> {
  if (!video.isBlack()) return true;
  if (!Number.isFinite(video.duration)) return false;
  for (const seconds of [FIRST_FALLBACK_SECONDS, SECOND_FALLBACK_SECONDS]) {
    if (video.duration <= seconds) return false;
    await video.seekTo(Math.min(seconds, Math.max(video.duration - 0.1, 0)));
    if (!video.isBlack()) return true;
  }
  return false;
}
