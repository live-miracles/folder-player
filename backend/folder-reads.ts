import { Worker } from "node:worker_threads";

import type { getFolderView } from "./config-api.js";
import type { PlaylistSummary } from "./event-overview.js";

export type FolderRead = { kind: "view" | "overview"; folderPath: string };
export type FromReadWorker = { result: unknown } | { error: string };

// Reads in a worker thread so the main process, and with it the window, stays responsive while a
// network share answers. Aborting stops the worker and rejects.
function runFolderRead(
  read: FolderRead,
  signal?: AbortSignal,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./folder-read-worker.js", import.meta.url),
      { workerData: read },
    );
    signal?.addEventListener(
      "abort",
      () => {
        reject(new Error("The folder is no longer needed."));
        void worker.terminate();
      },
      { once: true },
    );
    worker.once("message", (message: FromReadWorker) => {
      if ("result" in message) resolve(message.result);
      else reject(new Error(message.error));
      void worker.terminate();
    });
    worker.once("error", reject);
  });
}

// What the playlist editor shows for a folder
export function readFolderView(folderPath: string) {
  return runFolderRead({ kind: "view", folderPath }) as Promise<
    ReturnType<typeof getFolderView>
  >;
}

// What the event overview shows for a container
export function readEventOverview(folderPath: string, signal?: AbortSignal) {
  return runFolderRead({ kind: "overview", folderPath }, signal) as Promise<
    PlaylistSummary[]
  >;
}
