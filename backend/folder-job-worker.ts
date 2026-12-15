import { parentPort, workerData } from "node:worker_threads";

import { writeConfig } from "./config-file.js";
import { createPresetFileRecursively } from "./preset-generator.js";
import type { FolderJob, FromMain, FromWorker } from "./folder-jobs.js";

// Runs in a worker thread: does one write job with the synchronous file calls so a slow network
// share can't freeze the main process, and posts back the result or why it failed.
const port = parentPort!;
const post = (message: FromWorker) => port.postMessage(message);

// Electron's shell exists only in the main process, so the Recycle Bin is asked of it
let nextTrashId = 0;
const pendingTrash = new Map<
  number,
  { resolve: () => void; reject: (error: Error) => void }
>();
port.on("message", (message: FromMain) => {
  const pending = pendingTrash.get(message.trashed);
  if (!pending) return;
  pendingTrash.delete(message.trashed);
  if (message.error === undefined) pending.resolve();
  else pending.reject(new Error(message.error));
});
const trash = (filePath: string) =>
  new Promise<void>((resolve, reject) => {
    const id = nextTrashId++;
    pendingTrash.set(id, { resolve, reject });
    post({ trash: filePath, id });
  });

async function run(job: FolderJob): Promise<unknown> {
  if (job.kind === "save-config") {
    writeConfig(job.folderPath, new Map(job.config));
    return undefined;
  }
  return createPresetFileRecursively(
    job.folderPath,
    job.enableBus,
    job.collapse,
    job.customParentFolder,
    { trash },
  );
}

run(workerData as FolderJob).then(
  (result) => post({ result }),
  (err: unknown) =>
    post({ error: err instanceof Error ? err.message : String(err) }),
);
