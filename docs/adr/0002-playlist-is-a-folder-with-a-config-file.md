# A playlist is a folder with a config file, and nothing inside one is a playlist

Create vMix Preset used to walk every folder below the one you selected and build a preset wherever it found a config file. It also treated the selected folder itself as a playlist as soon as it held a file whose name starts with a number. Both rules broke on real content folders:

- A name like `30 years intro.mp4` starts with a number, so it is read as key `30`. A grouping folder with one stray file like that was turned into a playlist, and a config file was written into it.
- Playlists sit under event folders that are 3 to 5 levels down a network share. The walk read every directory below the selected one, including each playlist's photo folders, with a blocking call per directory and a full folder scan for each.

## Decision

- A playlist is a folder that has a config file. Numbered media does not make one. A folder becomes a playlist when the user saves its config or creates its preset there.
- Folders inside a playlist are never playlists. The walk stops at a playlist and does not read what is inside it. If a folder directly inside a playlist has a config file of its own, the playlist's report warns that it is ignored, and it is neither built nor opened.
- On a folder with no config file, Create walks the folders below it and builds each playlist it finds. The folder's own numbered media is left alone, and the report says how many items were ignored and that saving its config makes it a playlist. Only when no playlist is found below does Create build the folder itself, from its numbered media.
- Opening a folder in the app only reads it. Nothing is written until the user saves the config or creates the preset.
- The sidebar tree lists one level at a time, only when a node is expanded, and checks each child for a config file. It never scans for playlists in advance. (The event overview does, for the one container that is open: [ADR 0004](0004-event-overview-and-preset-status.md).)

## Consequences

- A playlist nested inside another playlist can no longer be built by selecting the outer folder. The warning says so, and the inner one is built by selecting it.
- A folder that is both a container and has stray numbered media needs the stray files renamed or moved if it should ever become a playlist, or its config saved on purpose.
- The walk reads far fewer directories, which matters on network shares, and a playlist's photo folders are never visited.
- Playlists can no longer be found by the number of files in a folder, so a new folder with media but no config appears in the tree as a plain folder until it is opened and its config saved or its preset created.
