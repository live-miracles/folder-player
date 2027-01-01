# Item options

The playlist editor lists every playlist item with its type and options. Change them, then
save (`Ctrl+S`): the options are stored in `folder-player.vfp` in the content folder and used the
next time you create the vMix preset. Double-clicking a `folder-player.vfp` file opens its
folder in the app. Older `folder-player.txt` files are converted to `folder-player.vfp` the
next time you save the options or create the preset.

| Option  | Items                        | What it does                                                                       |
| ------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| Camera  | all                          | Layers the `Cam` input of the [base preset](../1-getting-started/2-base-preset.md) |
| Mic     | all                          | Layers the `Mic` input of the base preset                                          |
| Loop    | audio and video              | Loops the file                                                                     |
| Volume  | audio and video              | The item's volume in percent: 0 to 1000, 100 by default                            |
| Seconds | photo folders and PowerPoint | How long each slide stays up, in seconds: 1 to 1000, 10 by default                 |

The camera and microphone are independent: an item can use either, both or neither. See
[how layers are stacked](../1-getting-started/2-base-preset.md#how-layers-are-stacked).

## Report

The line above the list counts the problems the app found in the folder, for example an item
that uses the camera when the base preset has no `Cam` input, an audio file with no image,
slideshow or camera to show, or a video covered by an image overlay. Click it to read them
all. An item with a problem also has a mark next to its number.

## Is the preset up to date?

The same line says whether the folder's preset still matches what it was created from. It is
**out of date** when you have since changed the base preset, an item option, or which files
are in the folder; create the preset again to update it. These changes are not noticed:

- a file replaced by another with the same name (the preset plays the new one)
- the content folder moved to another place, which breaks the file paths in the preset
- a change in **Preset settings**

A preset made by an older version of the app shows only as **created**, until you create it again.
