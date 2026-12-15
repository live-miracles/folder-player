# Coding Standards

How code and docs in this repo should be written. `AGENTS.md` holds the project map and the checks to run; this file holds the rules a review checks a change against. Where a review tool brings its own heuristics (such as code smells), the rules here win.

## Design

- **Keep rules DOM-free and in their own module.** Logic that decides something (playlist items from file names, config parsing, preset building, path and Recent folders rules) lives in a plain module such as `playlist.ts`, `config-file.ts`, `paths.ts` or `recent-folders.ts`, with a test file beside it. `ui/app.ts`, `ui/config.ts`, `backend/main.ts` and the preload only wire that logic to the DOM, IPC and Electron. When one of them grows a new decision, move it out.
- **One module owns each file format.** `config-file.ts` is the only place that reads or writes `folder-player.vfp`; `base-preset.ts` and `preset-generator.ts` own the vMix XML. Don't parse these anywhere else.
- **Pass dependencies in.** A module that needs the clock, storage, the file system or callbacks takes them as parameters instead of reaching for globals, so a test can drive it.
- **Return results rather than mutate.** Prefer a function that returns the new value or a summary over one that edits its arguments in place.
- **Small interfaces, a lot behind them.** Export few functions with simple parameters. Before adding a wrapper, ask what complexity would come back if it were deleted; if none, call the real thing directly.
- **No speculative generality.** Don't add options, parameters or abstraction layers for a need nobody has yet. One implementation needs no interface in front of it.
- **A second copy of a UI pattern is the cue to extract it.** When a change repeats the shape of existing code (a confirm dialog, a list row, an IPC call wrapper), share one helper instead of pasting it with different names.
- **Name what a thing is or does,** using the terms in `GLOSSARY.md`. If no honest name comes, the design is still unclear.
- **Content folders may be on a network share.** Don't read a folder until the user opens it, and never block the UI on a folder read.

## TypeScript

- `strict` is on for every project; keep it that way. Don't use `any`: use `unknown` and narrow it, or write the type.
- Give a domain concept its own type (a union of string literals or a small object type) instead of a bare `string` or `number`.
- Fields that always travel together become one type.
- Mark a promise you deliberately don't await with `void`; oxlint fails on an unhandled one.

## Tests

Tests use `node:test` and `node:assert/strict`, in a `*.test.ts` file beside the module they cover.

- **Test behaviour through the exports.** A test calls the module's exported functions and checks what they return or report. It doesn't reach into private helpers, and it still passes after a refactor that keeps the behaviour.
- **Fake only what crosses the edge of the app:** the clock, Electron, the network, the file system (or use a temporary folder). Don't mock this repo's own modules.
- **Expected values are literals,** worked out by hand or taken from the spec. Never recompute them the way the code does.
- **One behaviour per test,** named for what it shows ("an overlay with the same key goes on top of its video"), not how the code does it.
- **Bug fixes start with a failing test** when the bug is in testable logic.

## Docs

The docs answer two questions only: what can this app do, and how do I do the non-obvious things. Readers are AV operators.

- Don't explain what the UI already makes obvious: no button-by-button tours, no "click X to do X". Mention a control only when it hides something worth knowing.
- Do highlight what a new user wouldn't guess: file numbering rules, overlays, `+` reuse, the base preset's `Cam` and `Mic` inputs, the custom parent folder.
- Say each thing once, in the page it belongs to, and link to it from elsewhere. No changelog-style narration or speculative options.
- When a change alters a feature, numbering rule or option, update every page in `docs/` and `README.md` that describes it in the same change.
