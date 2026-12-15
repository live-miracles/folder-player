// Makes thumbnails in helper processes, a few at a time, so a slow network share can only
// stall a helper and never the main process.

// One helper process that makes one thumbnail at a time
export type Helper = {
  make(originalPath: string, size: number): Promise<Buffer>;
  // False once the helper's process has ended on its own
  isAlive?(): boolean;
  // Ends the helper; a make in progress rejects
  kill(): void;
};

export type ThumbnailMakerDeps = {
  start: () => Helper;
  // How many helpers run together
  helpers: number;
  // Gives up on a thumbnail (and restarts its helper) after this long
  timeoutMs: number;
};

export type ThumbnailMaker = {
  make(originalPath: string, size: number): Promise<Buffer>;
  stop(): void;
};

// Windows sometimes fails a thumbnail that works a moment later ("Failed to get thumbnail
// from local thumbnail cache reference"), mostly when several are being made, so a failure
// is tried again before it counts
const ATTEMPTS = 3;

type Job = {
  tries?: number;
  path: string;
  size: number;
  resolve: (image: Buffer) => void;
  reject: (error: Error) => void;
};

export function createThumbnailMaker(deps: ThumbnailMakerDeps): ThumbnailMaker {
  const idle: Helper[] = [];
  const waiting: Job[] = [];
  let started = 0;

  function run(helper: Helper, job: Job): void {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      helper.kill();
      job.reject(new Error("The thumbnail took too long"));
      // The helper is replaced
      discard();
    }, deps.timeoutMs);
    helper.make(job.path, job.size).then(
      (image) => {
        if (over) return;
        clearTimeout(timer);
        job.resolve(image);
        release(helper);
      },
      (error: unknown) => {
        if (over) return;
        clearTimeout(timer);
        job.tries = (job.tries ?? 0) + 1;
        // A failure of one file leaves the helper fit for the next
        if (job.tries < ATTEMPTS && helper.isAlive?.() !== false) {
          run(helper, job);
          return;
        }
        job.reject(error instanceof Error ? error : new Error(String(error)));
        release(helper);
      },
    );
  }

  function release(helper: Helper): void {
    if (helper.isAlive?.() === false) return discard();
    const next = waiting.shift();
    if (next) run(helper, next);
    else idle.push(helper);
  }

  function discard(): void {
    started--;
    const next = waiting.shift();
    if (next) dispatch(next);
  }

  function dispatch(job: Job): void {
    const helper = idle.pop();
    if (helper) return run(helper, job);
    if (started < deps.helpers) {
      started++;
      return run(deps.start(), job);
    }
    waiting.push(job);
  }

  return {
    make: (path, size) =>
      new Promise((resolve, reject) =>
        dispatch({ path, size, resolve, reject }),
      ),
    stop() {
      for (const helper of idle.splice(0)) helper.kill();
      started = 0;
    },
  };
}
