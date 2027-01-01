# vMix Folder Player

Turns a content folder of numbered media files into a vMix preset that AV operators open and play.

## Language

**Key**:
The number at the start of a file or folder name that sets its place in the playlist, such as `3` or `3_1`. `03` and `3` are the same key.
_Avoid_: index, sequence number, prefix

**Config file**:
The `folder-player.vfp` file in a content folder: JSON holding the item options for each key, and the file name and fingerprint of the preset last generated there.
_Avoid_: config text, settings file, options file

**Content folder**:
The folder opened in the app, which is the root of the sidebar tree and the entry kept in Recent folders. It is a container or a playlist. Opening a playlist makes the folder holding its base preset the content folder, when that is the playlist or its parent.
_Avoid_: root, workspace, project

**Playlist**:
A folder that has a config file. A folder becomes one only when the user saves its config or creates its preset there: media named with a number does not make one. Folders inside a playlist are never playlists.
_Avoid_: playlist folder

**Container**:
A folder that has no config file and groups playlists in its subfolders.
_Avoid_: parent folder, group

**Event overview**:
The table shown for a container in place of the playlist editor: every playlist below it with its number of items, problems and preset status.
_Avoid_: dashboard, container page

**Playlist item**:
The files sharing one key that play as one vMix input, together with its overlay and layers.
_Avoid_: entry, row, group

**Overlay**:
The image, photo folder or PowerPoint shown on top of the audio or video with the same key, or on top of the camera for an image with the camera on.
_Avoid_: top, visual, helper input

**Layer**:
An input stacked on a playlist item's input: Mic, Cam or its overlay, in that order.
_Avoid_: overlay (for Mic and Cam)

**Base preset**:
The `base.vmix` file a generated preset starts from, found in the content folder or its parent; it provides the Cam and Mic inputs.
_Avoid_: template, base file

**Preset status**:
Whether a playlist's generated preset exists and still matches the base preset, files and item options it was built from.
_Avoid_: sync state, freshness

**Item options**:
The settings one key has in the config file: its file types, camera, microphone, loop, volume and seconds per slide.
_Avoid_: config entry, option tokens, flags

**Unsaved changes**:
The edits on the page that are not yet written to the folder's config file.
_Avoid_: dirty state, pending edits

**Preset settings**:
The enable bus, collapse inputs and custom parent folder applied whenever a preset is created. They belong to the app, not to a folder, and are not stored in the config file.
_Avoid_: config, global options, home settings

**Playlist editor**:
The part of the window that shows the selected folder's playlist items and edits their item options.
_Avoid_: config page, config view

**Thumbnail**:
The small picture of a playlist item's image, video, photo folder or PowerPoint shown in the playlist editor. "Preview" names only the view with large thumbnails.
_Avoid_: preview, preview image
