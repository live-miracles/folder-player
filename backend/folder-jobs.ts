import { Worker } from "node:worker_threads";

import type { ItemOptions } from "./config-file.js";
import type { PresetOptions, PresetReport } from "./preset-generator.js";

export type FolderJob =
  | { kind: "save-config"; folderPath: string; config: [string, ItemOptions][] }
  | {
      kind: "create-preset";
      folderPath: string;
      enableBus: string;
      collapse: boolean;
      customParentFolder: string;
    };

// What the worker posts to the main process, and what the main process answers to a trash request
export type FromWorker =
  | { result: unknown }
  | { error: string }
  | { trash: string; id: number };
export type FromMain = { trashed: number; error?: string };

// Runs a job that writes in a folder in a worker thread, so the main process, and with it the
// window, stays responsive while a network share answers. Rejects with the reason it failed.
function runFolderJob(
  job: FolderJob,
  options?: PresetOptions,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./folder-job-worker.js", import.meta.url),
      {
        workerData: job,
      },
    );
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      finish();
      void worker.terminate();
    };
    worker.on("message", (message: FromWorker) => {
      if ("trash" in message) {
        const { id } = message;
        const reply: FromMain = { trashed: id };
        const answer = (error?: string) => {
          if (error !== undefined) reply.error = error;
          // A worker has no target origin, so the rule for window.postMessage doesn't apply
          // oxlint-disable-next-line unicorn/require-post-message-target-origin
          worker.postMessage(reply);
        };
        options?.trash(message.trash).then(
          () => answer(),
          (err: unknown) =>
            answer(err instanceof Error ? err.message : String(err)),
        );
      } else if ("error" in message) {
        settle(() => reject(new Error(message.error)));
      } else {
        settle(() => resolve(message.result));
      }
    });
    worker.once("error", (err) => settle(() => reject(err)));
    worker.once("exit", () =>
      settle(() => reject(new Error("The folder job stopped unexpectedly."))),
    );
  });
}

export async function saveFolderConfig(
  folderPath: string,
  config: [string, ItemOptions][],
): Promise<void> {
  await runFolderJob({ kind: "save-config", folderPath, config });
}

export function createPreset(
  folderPath: string,
  enableBus: string,
  collapse: boolean,
  customParentFolder: string,
  options: PresetOptions,
): Promise<PresetReport[]> {
  return runFolderJob(
    {
      kind: "create-preset",
      folderPath,
      enableBus,
      collapse,
      customParentFolder,
    },
    options,
  ) as Promise<PresetReport[]>;
}
