# Coding Standards

What a review checks a change against. Where a review tool brings its own heuristics (such as code smells), the rules here win.

## Code

- **Keep rules DOM-free and in their own module.** Logic that decides something (playlist items from file names, config parsing, preset building, path and Recent folders rules) lives in a plain module such as `playlist.ts`, `config-file.ts` or `paths.ts`, with a `*.test.ts` file beside it. `ui/app.ts`, `ui/config.ts`, `backend/main.ts` and the preload only wire that logic to the DOM, IPC and Electron. When one of them grows a new decision, move it out.
- **One module owns each file format.** Only `config-file.ts` reads or writes `folder-player.vfp` (and the legacy `folder-player.txt`), only `thumbnail-cache.ts` the thumbnail cache, and `base-preset.ts` and `preset-generator.ts` own the vMix XML.
- **Content folders may be on a network share.** Don't read a folder until the user opens it, and never block the UI on a folder read.
- **Pass dependencies in.** A module that needs the clock, storage, the file system or callbacks takes them as parameters, so a test can drive it.
- **No speculative generality:** no option, wrapper or interface for a need nobody has yet.
- **A second copy of a UI pattern is the cue to extract it** (a confirm dialog, a list row, an IPC call wrapper).
- No `any`. A domain concept gets its own type instead of a bare `string` or `number`.

## Tests

- Test behaviour through a module's exports. Fake only the clock, Electron, the network and the file system (or use a temporary folder), never this repo's own modules.
- Expected values are literals, never recomputed the way the code does.
- A bug fix starts with a failing test when the bug is in testable logic.

## Docs

They answer two questions for AV operators: what can this app do, and how do I do the non-obvious things. No button-by-button tours.

- Do highlight what a new user wouldn't guess: file numbering rules, overlays, `+` reuse, the base preset's `Cam` and `Mic` inputs, the custom parent folder.
- A change to a feature, numbering rule or option updates every page in `docs/` and `README.md` that describes it in the same change.
- Say each thing once and link to it. No changelog-style narration.
