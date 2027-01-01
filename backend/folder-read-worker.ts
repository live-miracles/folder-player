import { parentPort, workerData } from "node:worker_threads";

import { getFolderView } from "./config-api.js";
import { getEventOverview } from "./event-overview.js";
import type { FolderRead, FromReadWorker } from "./folder-reads.js";

// Runs in a worker thread: does one read with the synchronous file calls so a slow network share
// can't freeze the main process, and posts back the result or why it failed.
const port = parentPort!;
const post = (message: FromReadWorker) => port.postMessage(message);

async function run({ kind, folderPath }: FolderRead): Promise<unknown> {
  return kind === "view"
    ? getFolderView(folderPath)
    : getEventOverview(folderPath);
}

run(workerData as FolderRead).then(
  (result) => post({ result }),
  (err: unknown) =>
    post({ error: err instanceof Error ? err.message : String(err) }),
);
