# Agent Guide

## Where things are

- [CODING_STANDARDS.md](CODING_STANDARDS.md): read before writing code, tests or docs.
- `GLOSSARY.md`: the project's terms, used in code, docs and issues.
- `docs/adr/`: decisions and why. Read the ones that touch the area, and say so when you contradict one.
- `docs/agents/issue-tracker.md`: GitHub Issues and triage labels.
- `skills/`: shared by Claude Code and Codex through symlinks; add new skills there. For a UI change, use `app-demo` to take stills at the default and at the minimum window size (`--size 800x500`).

Not obvious from the file names:

- **Folder reads never run in the main process**, so a slow network share can't freeze the window: `folder-reads.ts` (the playlist editor, the event overview) and `folder-jobs.ts` (Save, Create preset) run them in worker threads. The save worker asks the main process to move an old preset to the Recycle Bin.
- **Thumbnails are made in helper processes**, because Windows makes one on the calling thread: `thumbnail-helper-process.ts` starts the app again with `--thumbnail-helper`, and `launch.ts`, the entry point, runs `thumbnail-helper.ts` for it instead of `main.ts`.
- `preload/preload.ts` exposes `window.api`; keep it in step with `FolderPlayerApi` in `ui/types.ts`.
- The page's DOM-free rules sit beside it: `ui/edited-config.ts` (the playlist editor), `event-overview.ts`, `opening.ts`, `paths.ts`, `recent-folders.ts`, `report.ts`, `settings.ts` (everything kept in localStorage).

## Before committing

Run `npm test`, `npm run format:check` and `npm run lint`. The pre-commit hook refuses partly staged files.

## Releases

Follow the Publishing steps in `README.md`. After the release workflow finishes, write notes with `gh release edit vX.Y.Z --notes-file <file>`: what changed for users in plain language, no docs, tooling or refactor-only commits, ending with a link to the compare view from the previous tag.
