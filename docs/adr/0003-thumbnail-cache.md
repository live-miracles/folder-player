# Thumbnails come from a local cache, shown first and checked after

Status: accepted.

The playlist editor's preview view draws each thumbnail from the original file: images and photo folder tiles as `<img src="file:///…">`, videos by seeking a `<video>` element to a frame. Content folders usually sit on a network share, so every time a folder is selected the full originals come over the network again. Each tile stays black until its file arrives, then flashes in. Opening the same folder a second time is no faster than the first.

## Decision

- The app keeps a cache of thumbnails, made with the Windows thumbnailer (`nativeImage.createThumbnailFromPath`). Each thumbnail is a JPEG about 480px on its longest edge, or a PNG when the original has transparency (a JPEG would turn clear pixels black and hide the camera placeholder behind a lower third). Cached files are named `<hash>.thumb`, as either format may be inside. It covers images, the four tiles of each photo folder, videos, and the first slide of a PowerPoint where the PC can render one. When a thumbnail can't be made, the icon shows as it does today.
- The cache lives in the app's data folder, never in the content folder. Each thumbnail is named by a hash of the original's path. One `index.json` records, for each path, the size and modified time the thumbnail was made from and when it was last used.
- When a folder is selected, a cached thumbnail shows at once. The original is then checked in the background with a `stat`. If its size or modified time changed, a new thumbnail is made and swapped in.
- A thumbnail that isn't cached yet shows a neutral placeholder and fades in when it is ready, instead of black then a flash.
- When the app starts, a background sweep deletes thumbnails not used for 7 days, then the least recently used ones until the cache is under 500 MB. There is no clear-cache button.

## Considered and rejected

- **Size and modified time in the cache name.** Then a thumbnail could only be found after a `stat`, which costs a network round trip per file. Naming by path and checking afterwards is what lets a cached thumbnail show immediately.
- **Copying the original into the cache.** The slow part is decoding and moving large originals, so a copy saves little and fills the disk.
- **Hashing file contents.** That reads the whole file over the network on every check.
- **A cache folder inside the content folder.** Content folders are copied around and opened in vMix. The cache would clutter them, and on a share it would be slow too.

## Consequences

- The first open of a folder is still limited by the network, but repeat opens within 7 days show thumbnails at once.
- An image or video changed on the share shows its old thumbnail for a moment, until the background check swaps it.
- Thumbnail quality depends on the Windows thumbnailer. PowerPoint thumbnails need Office or a viewer installed on that PC.

## Video frames

A video's thumbnail is the frame the Windows thumbnailer picks, the same one Explorer shows. Only when that frame is all black (allowing for a little compression noise) does the app fall back to today's lookup: it seeks a `<video>` element to the 2s mark, then the 5s mark, and the frame it finds is cached like any other thumbnail. The fallback streams part of the video over the network, so it runs only for videos the Windows frame doesn't cover, and only until their thumbnail is cached.
