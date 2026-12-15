import { spawn } from "node:child_process";

import type { Helper } from "./thumbnail-maker.js";

// Starts a second copy of the app that only makes thumbnails. appPath is the app's folder
// when run from source, and null once packaged, where the app is its own executable.
export function startThumbnailHelper(appPath: string | null): Helper {
  const args = appPath
    ? [appPath, "--thumbnail-helper"]
    : ["--thumbnail-helper"];
  const child = spawn(process.execPath, args, {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
  });
  let nextId = 0;
  const pending = new Map<
    number,
    { resolve: (image: Buffer) => void; reject: (error: Error) => void }
  >();
  const failAll = (message: string) => {
    for (const { reject } of pending.values()) reject(new Error(message));
    pending.clear();
  };
  child.on(
    "message",
    (reply: { id: number; image?: string; error?: string }) => {
      const job = pending.get(reply.id);
      pending.delete(reply.id);
      if (reply.image !== undefined)
        job?.resolve(Buffer.from(reply.image, "base64"));
      else job?.reject(new Error(reply.error ?? "The thumbnailer failed"));
    },
  );
  let alive = true;
  child.on("exit", () => {
    alive = false;
    failAll("The thumbnail helper stopped");
  });
  child.on("error", (error) => failAll(error.message));
  return {
    make: (originalPath, size) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        child.send({ id, path: originalPath, size }, (error) => {
          if (error) {
            pending.delete(id);
            reject(error);
          }
        });
      }),
    isAlive: () => alive,
    kill: () => child.kill(),
  };
}
