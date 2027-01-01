# Opening a container lists the playlists below it, with the status of each preset

Before a show, operators need to know whether every day of an event is ready. Opening the event's folder only said that it groups playlists, so they had to open each one. Nothing showed that a preset was created before the last change to its folder.

## Decision

- Opening a container reads every playlist below it and shows them in the event overview. [ADR 0002](0002-playlist-is-a-folder-with-a-config-file.md) keeps the sidebar tree from scanning for playlists in advance, and that still holds: the tree lists one level at a time. The overview scans only the container that is open, with the same walk and limits as Create All Presets, so it never lists something Create would not build.
- The scan runs in a worker thread, and opening another container stops it, so a slow network share holds up neither the window nor the next folder.
- Creating a preset saves a fingerprint in the config file: a hash of the base preset's XML and of each item's key, file names, file types and options. The preset is up to date while the folder still gives the same fingerprint.

## Considered and rejected

- **Comparing modified times.** Copying an event to another drive changes them, and the config file is always written just after the preset.
- **Comparing the preset file with a newly generated one.** Input keys are random, and an operator may have saved the preset again from vMix.
- **Putting the folder's path in the fingerprint.** A share can have another drive letter on each PC, so a preset would look out of date on all but one.

## Consequences

- Moving an event's folder breaks the absolute paths in its presets, and the status doesn't notice. Neither does it notice changed preset settings, which belong to the app and not to the folder.
- A preset made by an older version has no fingerprint, so it shows only as created.
- The first overview of a large event on a slow share takes a while: it reads every playlist in it.
