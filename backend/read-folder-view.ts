import { Worker } from "node:worker_threads";

import type { getFolderView } from "./config-api.js";

type WorkerMessage =
  | { view: ReturnType<typeof getFolderView> }
  | { error: string };

// What the playlist editor shows for a folder, read in a worker thread so the main process,
// and with it the window, stays responsive while a network share answers.
export function readFolderView(
  folderPath: string,
): Promise<ReturnType<typeof getFolderView>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./folder-view-worker.js", import.meta.url),
      { workerData: folderPath },
    );
    worker.once("message", (message: WorkerMessage) => {
      if ("view" in message) resolve(message.view);
      else reject(new Error(message.error));
      void worker.terminate();
    });
    worker.once("error", reject);
  });
}
