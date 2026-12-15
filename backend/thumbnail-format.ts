// The part of Electron's NativeImage that a thumbnail is encoded from
export type EncodableImage = {
  // 4 bytes per pixel in blue, green, red, alpha order
  toBitmap(): Buffer;
  toPNG(): Buffer;
  toJPEG(quality: number): Buffer;
};

const JPEG_QUALITY = 80;

// Whether any pixel is not fully opaque, given the pixels as Electron's `toBitmap()`
// returns them.
export function hasTransparency(bitmap: Buffer): boolean {
  for (let i = 3; i < bitmap.length; i += 4) {
    if (bitmap[i] < 255) return true;
  }
  return false;
}

// A thumbnail is a JPEG, which is small but has no transparency and would turn a
// transparent image's clear pixels black. An image with transparency is a PNG instead,
// so the camera placeholder behind a lower third still shows through.
export function encodeThumbnail(image: EncodableImage): Buffer {
  return hasTransparency(image.toBitmap())
    ? image.toPNG()
    : image.toJPEG(JPEG_QUALITY);
}
