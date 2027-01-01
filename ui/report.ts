// What the report says in one line: the status bar above the playlist, the mark on an item with a
// problem, and the title after presets are created. No DOM.
import type { Alert, PresetReport, PresetStatus } from "./types.js";

export type ReportLevel = "error" | "warning" | "ok";

export function countAlerts(alerts: Alert[]) {
  return {
    errors: alerts.filter((alert) => alert.type === "error").length,
    warnings: alerts.filter((alert) => alert.type === "warning").length,
  };
}

export function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// A count of zero is left out: "0 errors" in red reads like a problem
export function problemsText(errors: number, warnings: number) {
  return [
    errors > 0 ? plural(errors, "error") : "",
    warnings > 0 ? plural(warnings, "warning") : "",
  ]
    .filter(Boolean)
    .join(", ");
}

// The status bar: the worst level, the counts, and the most important message
export function summarizeReport(alerts: Alert[]): {
  level: ReportLevel;
  text: string;
  detail: string;
} {
  const { errors, warnings } = countAlerts(alerts);
  if (errors + warnings === 0)
    return { level: "ok", text: "No problems found", detail: "" };

  const first = alerts.find((alert) => alert.type === "error") ?? alerts[0];
  return {
    level: errors > 0 ? "error" : "warning",
    text: problemsText(errors, warnings),
    detail: first.key ? `${first.key}: ${first.msg}` : first.msg,
  };
}

// The mark on a playlist item, or null when nothing is wrong with it
export function itemProblem(alerts: Alert[], key: string) {
  const own = alerts.filter((alert) => alert.key === key);
  if (own.length === 0) return null;
  return {
    level: own.some((alert) => alert.type === "error") ? "error" : "warning",
    text: own.map((alert) => alert.msg).join("\n"),
  } as const;
}

export const PRESET_STATUS: Record<
  PresetStatus,
  { label: string; icon: string; tone: "ok" | "warning" | "neutral" }
> = {
  none: { label: "Not created", icon: "circle-dashed", tone: "neutral" },
  current: { label: "Up to date", icon: "circle-check", tone: "ok" },
  outdated: { label: "Out of date", icon: "file-clock", tone: "warning" },
  unknown: { label: "Created", icon: "file-check", tone: "neutral" },
};

// The title of the window shown after Create. A playlist without a base preset gets no preset.
export function createdTitle(reports: PresetReport[]) {
  const playlists = reports.filter((report) => report.playlist).length;
  const created = reports.filter((report) => report.presetFile).length;
  if (created === 0) return "No preset created";
  if (created < playlists) return `Created ${created} of ${playlists} presets`;
  return created === 1 ? "Preset created" : `Created ${created} presets`;
}
