// The app's entry point. A second copy of the app started with --thumbnail-helper only
// makes thumbnails (see thumbnail-maker.ts); it must not take the single-instance lock or
// open a window, so it never loads main.ts.
if (process.argv.includes("--thumbnail-helper")) {
  await import("./thumbnail-helper.js");
} else {
  await import("./main.js");
}
