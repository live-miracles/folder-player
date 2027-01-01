import path from "path";

import {
  ALERT,
  getFolderState,
  getNestedPlaylistAlerts,
  naturalCompare,
} from "./config-api.js";
import { findPlaylists } from "./playlist-walk.js";
import type { PresetStatus } from "./preset-status.js";

export type PlaylistSummary = {
  folder: string;
  name: string; // the path below the event folder: "Day 3 / Morning"
  items: number;
  errors: number;
  warnings: number;
  presetFile: string | null;
  presetStatus: PresetStatus;
  failure: string | null; // why the playlist could not be read
};

// Every playlist below a container with its state, for the event overview. One that can't be read
// is listed with the reason, so it doesn't hide the others.
export async function getEventOverview(
  folderPath: string,
): Promise<PlaylistSummary[]> {
  const folders = (await findPlaylists(folderPath)).sort(naturalCompare);
  const summaries: PlaylistSummary[] = [];
  for (const folder of folders) {
    const name = path.relative(folderPath, folder).split(path.sep).join(" / ");
    try {
      const state = getFolderState(folder);
      const alerts = [
        ...state.alerts,
        ...(await getNestedPlaylistAlerts(folder)),
      ];
      summaries.push({
        folder,
        name,
        items: state.items.length,
        errors: alerts.filter((a) => a.type === ALERT.ERROR).length,
        warnings: alerts.filter((a) => a.type === ALERT.WARNING).length,
        presetFile: state.presetFile,
        presetStatus: state.presetStatus,
        failure: null,
      });
    } catch (err) {
      summaries.push({
        folder,
        name,
        items: 0,
        errors: 0,
        warnings: 0,
        presetFile: null,
        presetStatus: "none",
        failure: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return summaries;
}
