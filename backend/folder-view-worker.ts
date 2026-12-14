import { parentPort, workerData } from "node:worker_threads";

import { getFolderView } from "./config-api.js";

// Runs in a worker thread: reads one folder with the synchronous file calls so a slow network
// share can't freeze the main process, and posts back the view or why it failed. A worker's
// port has no target origin, so the rule for window.postMessage doesn't apply.
/* oxlint-disable unicorn/require-post-message-target-origin */
try {
  parentPort!.postMessage({ view: getFolderView(workerData as string) });
} catch (err) {
  parentPort!.postMessage({
    error: err instanceof Error ? err.message : String(err),
  });
}
