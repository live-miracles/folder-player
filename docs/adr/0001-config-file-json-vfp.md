# The config file is JSON in a fixed-name `folder-player.vfp`

The config file used to be `folder-player.txt`: one line per key, such as `3 AudioFile Image cam 150%`, meant to be edited by hand. Operators edit item options on the config page instead, and the app needed to remember more than options: a folder rename changes the name of the generated preset and used to leave the old preset behind. A plain `.txt` file also opens in Notepad on double-click, not in the app.

## Decision

- The config file is `folder-player.vfp`, with the same name in every content folder, never the folder's name. Finding a folder's config stays a single existence check, a folder rename needs no file rename, and a copied folder can't end up with two config files. `.vfp` reads as "vMix Folder Player", and the installer associates it with the app: it shows the app's icon and double-clicking it opens that folder in the app.
- The file is JSON, pretty-printed with four-space indentation and a trailing newline: `version`, `preset` (the file name of the last generated preset), `presetFingerprint` (what it was built from, [ADR 0004](0004-event-overview-and-preset-status.md)) and `items`.
- An item stores only the options that differ from the defaults, plus its `types`, so defaults can change later.
- `items` is an array sorted by key, not an object keyed by key: JavaScript orders integer-like object keys first, which would write `10` before `3_1`.
- Saving merges the changes into the JSON already on disk and keeps fields it doesn't know, at the top level and on items, so an older app version never drops fields a newer one added. A file with a higher `version` is read as far as this version understands it, with a warning. Writes go through a temporary file and a rename.
- Create vMix Preset writes the generated preset's file name to `preset`. When it differs from the folder's current name and that file is still in the folder, the old preset moves to the Recycle Bin (never a permanent delete: an operator may have changed it in vMix).
- An old `folder-player.txt` is still read when the folder has no `.vfp` file, and is converted, then deleted, the next time the config is saved or a preset is created. Words in it that this version doesn't recognise are dropped, since no newer text format exists.

## Consequences

- App versions before 7.0.0 can't read `folder-player.vfp`, so this ships as a major version. A folder converted by the new version looks like it has no config to an older one.
- Hand-editing is no longer the way to set options, though the file stays readable in a text editor.
- The Windows file association is registered by the installer, so it needs a build from `npm run dist` installed, not a development run.
