# Introduction

vMix Folder Player turns a folder of numbered media files into a vMix playlist. You put
the videos, audio, images, photo folders and PowerPoint decks for a session in one folder,
number them in the order they should play, and the app generates a vMix preset from them.

## From a folder to vMix

1. Create a folder and give every file a leading number to set its place in the playlist
   (see [Numbering files](../2-content-folder/1-numbering.md)). Put a `base.vmix` with your
   cameras, mics and outputs in the folder or its parent (see [Base vMix preset](2-base-preset.md)).

   ![The Film Night content folder in File Explorer: numbered images, videos, music and a photo folder, plus base.vmix, the generated Film Night.vmix, the config file and an unnumbered Notes.txt](https://raw.githubusercontent.com/live-miracles/folder-player/master/assets/folder-player-explorer.png)

2. Choose the folder with the **Browse** button in the left sidebar (the folders you
   open are kept under **Recent folders**). The playlist editor lists every playlist item
   with its type and options, with a [report](../2-content-folder/2-options.md#report) of any
   problems above the list. If you choose a folder that holds several playlists, you get an
   [overview of the event](#several-playlists-at-once) instead.

3. Review the playlist. For each item you can turn the camera and microphone on or off (for
   example, to put the host on camera over a lower-third image), and set loop, volume or
   slideshow time (see [Item options](../2-content-folder/2-options.md)). Switch to the
   preview view to see each item's media at a glance. Thumbnails are kept on this PC, so
   a folder you opened recently shows them at once, and a file you replace on a share
   updates a moment later. A PowerPoint shows its first slide where Office or a viewer is
   installed, and its icon otherwise.

   ![The playlist editor in preview view: a card with a thumbnail for every playlist item](https://raw.githubusercontent.com/live-miracles/folder-player/master/assets/folder-player-config-preview.png)

4. Click **Save** (it's enabled once you change something), then click
   **Create vMix Preset**. The app writes a `<folder name>.vmix` preset into the content
   folder, built from your base preset, and shows a report of any errors or warnings. If you
   rename the folder, the old preset moves to the Recycle Bin the next time you create the
   preset.

   ![The report after creating the preset: one folder, no issues](https://raw.githubusercontent.com/live-miracles/folder-player/master/assets/folder-player-report.png)

5. Click **Open in vMix** in that window.

   ![The generated Film Night preset open in vMix, with the playlist inputs after the Cam and Mic inputs from the base preset](https://raw.githubusercontent.com/live-miracles/folder-player/master/assets/folder-player-vmix.png)

## Several playlists at once

Choose the folder of a whole event to see every playlist below it in one table: how many items
each has, its problems, and whether its preset is
[up to date](../2-content-folder/2-options.md#is-the-preset-up-to-date). **Create All Presets**
builds them all. A folder counts as a playlist once you have saved its options or created its
preset, so a new day's folder is missing from the table until then.

## Supported inputs

Images, video files, audio files, folders of photos (played as a slideshow) and PowerPoint
`.pptx` files.
