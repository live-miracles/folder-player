import { hideEditorMessage, showEditorMessage } from "./editor-message.js";
import { summarizeEvent } from "./event-overview.js";
import { openPreset } from "./preset-actions.js";
import { PRESET_STATUS } from "./report.js";
import { errorText, escapeHtml, getReportSummaryHtml } from "./utils.js";
import type { PlaylistSummary } from "./types.js";

// A quick read shows the table straight away instead of flashing the message
const LOADING_MESSAGE_DELAY = 250;

const page = document.getElementById("event-overview")!;
const summary = document.getElementById("event-overview-summary")!;
const table = document.getElementById("event-overview-table")!;

// The event overview: every playlist below a container, in place of the playlist editor
export class EventOverview {
  private folder = "";
  private readId = 0;
  private playlists: PlaylistSummary[] | null = null;

  constructor(
    private readonly options: {
      onOpen: (folder: string) => void;
      onLoaded: () => void;
    },
  ) {
    table.addEventListener("click", (event) => {
      const target = event.target as Element;
      const preset = target.closest<HTMLElement>("[data-preset-file]");
      if (preset) {
        void openPreset(preset.dataset.presetFile!);
        return;
      }
      const row = target.closest<HTMLElement>("[data-folder]");
      if (row) this.options.onOpen(row.dataset.folder!);
    });
  }

  // True once the folder was read and no playlist was found below it
  isEmpty() {
    return this.playlists?.length === 0;
  }

  hide() {
    this.readId++;
    this.folder = "";
    this.playlists = null;
    page.classList.add("hidden");
  }

  // Reads the folder and shows its playlists. Reading the same folder again keeps the table on
  // screen until the new one is ready.
  async show(folder: string) {
    if (folder !== this.folder) this.hide();
    this.folder = folder;
    const readId = ++this.readId;
    const loading = setTimeout(() => {
      if (readId !== this.readId || this.playlists?.length) return;
      showEditorMessage({
        icon: "folder-search",
        title: "Looking for playlists…",
        body: "",
      });
    }, LOADING_MESSAGE_DELAY);

    try {
      const playlists = await window.api.getEventOverview(folder);
      if (readId !== this.readId) return;
      this.playlists = playlists;
      this.render(playlists);
    } catch (err) {
      if (readId !== this.readId) return;
      this.playlists = null;
      page.classList.add("hidden");
      showEditorMessage({
        icon: "folder-tree",
        title: "Can't list the playlists in this folder",
        body: errorText(err),
      });
    } finally {
      clearTimeout(loading);
    }
    this.options.onLoaded();
  }

  private render(playlists: PlaylistSummary[]) {
    page.classList.toggle("hidden", playlists.length === 0);
    if (playlists.length === 0) {
      showEditorMessage({
        icon: "folder-tree",
        title: "No playlists in this folder yet",
        body: "Open a folder of numbered media on the left, then save it or create its preset to make it a playlist.",
      });
      return;
    }
    hideEditorMessage();
    summary.textContent = summarizeEvent(playlists).join("  ·  ");
    table.innerHTML = playlists.map(getRowHtml).join("");
    (window as any).lucide?.createIcons();
  }
}

function getRowHtml(playlist: PlaylistSummary) {
  const { folder, name, failure, presetFile } = playlist;
  const nameHtml = `<td class="break-words"><button type="button" class="overview-name" title="${escapeHtml(folder)}">${escapeHtml(name)}</button></td>`;
  if (failure !== null)
    return `<tr class="overview-row" data-folder="${escapeHtml(folder)}">${nameHtml}<td colspan="4" class="text-danger">${escapeHtml(failure)}</td></tr>`;

  const status = PRESET_STATUS[playlist.presetStatus];
  const openHtml = presetFile
    ? `<button type="button" class="btn btn-sm btn-ghost btn-icon" data-preset-file="${escapeHtml(presetFile)}" title="Open in vMix" aria-label="Open the preset of ${escapeHtml(name)} in vMix"><i data-lucide="external-link"></i></button>`
    : "";
  return `<tr class="overview-row" data-folder="${escapeHtml(folder)}">
      ${nameHtml}
      <td class="text-right tabular-nums text-ink-muted">${playlist.items}</td>
      <td>${getReportSummaryHtml(playlist.errors, playlist.warnings)}</td>
      <td><span class="status status-${status.tone}"><i data-lucide="${status.icon}"></i>${status.label}</span></td>
      <td class="text-right">${openHtml}</td>
    </tr>`;
}
