import { FILE_TYPES, fileTypeOf } from "./file-manager.js";

// Pixels at or below this brightness (0-255) count as black, which leaves room for
// compression noise in a frame that is really black.
const BLACK_LUMA_THRESHOLD = 18;
// A frame is black when at least this share of its pixels are
const BLACK_PIXEL_SHARE = 0.96;

// Whether a frame is all black, given its pixels as Electron's `toBitmap()` returns them:
// 4 bytes per pixel in blue, green, red, alpha order.
export function isBlackBitmap(bitmap: Buffer): boolean {
  const pixels = bitmap.length / 4;
  if (pixels === 0) return false;
  let black = 0;
  for (let i = 0; i < bitmap.length; i += 4) {
    const luma =
      0.2126 * bitmap[i + 2] + 0.7152 * bitmap[i + 1] + 0.0722 * bitmap[i];
    if (luma <= BLACK_LUMA_THRESHOLD) black++;
  }
  return black / pixels >= BLACK_PIXEL_SHARE;
}

// Whether a made thumbnail is all black and so not worth keeping. Only a video's frame can
// be black by accident; an image that is black is what it is. The pixels are read lazily
// because decoding them costs. A thumbnail is only made of a file, so the name says the type
// without a stat on a network share.
export function isBlackThumbnail(
  originalPath: string,
  readBitmap: () => Buffer,
): boolean {
  return (
    fileTypeOf(originalPath, false) === FILE_TYPES.VIDEO &&
    isBlackBitmap(readBitmap())
  );
}
