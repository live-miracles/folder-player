// The event overview's rules with no DOM: the line above its table
import { plural, problemsText } from "./report.js";
import type { PlaylistSummary } from "./types.js";

export function summarizeEvent(playlists: PlaylistSummary[]) {
  const count = (test: (playlist: PlaylistSummary) => boolean) =>
    playlists.filter(test).length;
  const sum = (field: "errors" | "warnings") =>
    playlists.reduce((total, playlist) => total + playlist[field], 0);
  const unreadable = count((p) => p.failure !== null);
  const missing = count((p) => p.failure === null && p.presetStatus === "none");
  const outdated = count((p) => p.presetStatus === "outdated");

  return [
    plural(playlists.length, "playlist"),
    problemsText(sum("errors"), sum("warnings")),
    unreadable > 0 ? `${unreadable} can't be read` : "",
    missing > 0 ? `${plural(missing, "preset")} not created` : "",
    outdated > 0 ? `${plural(outdated, "preset")} out of date` : "",
  ].filter(Boolean);
}
