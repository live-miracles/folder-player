import { app, nativeImage } from "electron";

import { encodeThumbnail } from "./thumbnail-format.js";

// Runs in a second copy of the app, started by thumbnail-maker.ts. Windows makes a
// thumbnail on the calling thread, and on a network share that takes seconds, so it is
// done here where it can't stop the window.
app.disableHardwareAcceleration();
app.dock?.hide();

type Job = { id: number; path: string; size: number };

process.on("message", (job: Job) => {
  void (async () => {
    try {
      await app.whenReady();
      const image = await nativeImage.createThumbnailFromPath(job.path, {
        width: job.size,
        height: job.size,
      });
      if (image.isEmpty()) throw new Error("The thumbnailer made no image");
      process.send?.({
        id: job.id,
        image: encodeThumbnail(image).toString("base64"),
      });
    } catch (error) {
      process.send?.({
        id: job.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  })();
});

// The page that started this helper is gone
process.on("disconnect", () => app.quit());
