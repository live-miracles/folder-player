## Repo skills

Skills live in `skills/` and are shared with Claude Code and Codex through the
symlinks `.claude/skills` and `.agents/skills`; add new ones there, not in a
tool folder.

- `app-demo` - drive the real app with a scripted scenario: record the README
  demo GIF/video and screenshots with openly licensed demo media, or check a UI
  change. For a UI change, take stills at the default size and at the minimum
  window size (`--size 800x500`, see `minWidth` in `backend/main.ts`).

## Code map

Navigation only; correct an entry when a change makes it stale, and add one
only for a new module. Terms follow `GLOSSARY.md`.

- `backend/main.ts` - Electron main process: window, zoom, auto-update, the
  folder a `.vfp` file was opened from. `window-state.ts` remembers the window's
  display and position.
- `backend/config-api.ts` - the IPC side of the editor: a folder's state and
  view, subfolder listing for the tree, nested playlist alerts (read apart, after the
  folder is shown). `read-folder-view.ts` reads a folder's state in a worker
  thread (`folder-view-worker.ts`) so a slow network share can't freeze the
  window. `folder-jobs.ts` does the same for Save and Create preset
  (`folder-job-worker.ts`); the worker asks the main process to move an old
  preset to the Recycle Bin.
- `backend/config-file.ts` - the only module that reads and writes the config
  file (`folder-player.vfp`, and the legacy `folder-player.txt`).
- `backend/file-manager.ts` - lists a folder's media and reads keys from file
  names. `playlist.ts` combines the files sharing a key into playlist items
  (input, overlay, layers).
- `backend/thumbnail-cache.ts` - the only module that reads and writes the
  thumbnail cache (JPEGs and index in the app data folder). Windows makes a
  thumbnail on the calling thread, so `thumbnail-maker.ts` has helper
  processes (`thumbnail-helper-process.ts` starts the app again with
  `--thumbnail-helper`; `launch.ts`, the entry point, runs `thumbnail-helper.ts`
  for it instead of `main.ts`) make them, never the main process. `black-frame.ts`
  decides when a video's Windows frame is all black.
- `backend/base-preset.ts` - finds `base.vmix` and its `Cam` and `Mic` inputs.
  `preset-generator.ts` writes the generated vMix preset.
- `preload/preload.ts` - exposes `window.api` to the page; keep it in step with
  `FolderPlayerApi` in `ui/types.ts`.
- `ui/app.ts` - the page: sidebar, Recent folders, opening folders, Save and
  Create preset. `ui/config.ts` is the playlist editor (list and preview
  views); its DOM-free rules (applying the page's edits, when Save is enabled)
  are in `edited-config.ts`. `tree.ts` is the sidebar folder tree. `paths.ts` and
  `recent-folders.ts` hold the DOM-free path and Recent folders rules.
  `opening.ts` holds the DOM-free rules for opening a folder (provisional
  content folder, re-rooting, revert on a failed read).
  `thumbnails.ts` shows cached thumbnails, then refreshes them in the
  background; `folder-tiles.ts` reads a photo folder's four tiles;
  `video-frame.ts` picks a video frame that isn't black and sizes the capture.
  `settings.ts` reads and checks everything the page keeps in localStorage.
  `editor-message.ts`, `theme.ts` and `utils.ts` are small UI helpers.
- `docs/` - user documentation, indexed in `docs/README.md`.

## Coding standards

Read [CODING_STANDARDS.md](CODING_STANDARDS.md) before writing code, tests or
docs.

## Before committing

Run `npm test` (build and all tests) and make sure it passes before every
commit. The pre-commit hook formats staged files with Biome, lints staged
TypeScript with oxlint, and refuses a file that has both staged and unstaged
edits: stage it in full. CI also runs `npm run format:check` and
`npm run lint`; if formatting fails, run `npm run format`.

## Releases

Follow the Publishing steps in `README.md`. After the release workflow
finishes, write release notes on the GitHub release with
`gh release edit vX.Y.Z --notes-file <file>`. Summarise what changed for users
in plain language, leave out docs, tooling and refactor-only commits, and end
with a link to the compare view from the previous tag.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `live-miracles/folder-player` (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`,
`ready-for-agent`, `ready-for-human`, `wontfix`). See
`docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See
`docs/agents/domain.md`.
