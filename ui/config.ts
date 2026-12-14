import { loadFolderTiles, tileCells } from "./folder-tiles.js";
import {
  findNonBlackFrame,
  isBlackRgba,
  scaledHeight,
  THUMBNAIL_WIDTH,
} from "./video-frame.js";
import { fillThumbnails, type ThumbnailSlot } from "./thumbnails.js";
import { hideEditorMessage, showEditorMessage } from "./editor-message.js";
import { escapeHtml, getAlertItemHtml, getReportSummaryHtml } from "./utils.js";
import type {
  Alert,
  FolderView,
  ItemOptions,
  PlaylistItem,
  Thumbnail,
} from "./types.js";
import {
  applyEdits,
  canSave,
  isEdited,
  type EditedConfig,
  type OptionField,
  type TypeTag,
} from "./edited-config.js";
import {
  readConfigViewMode,
  STORAGE_KEYS,
  writeText,
  type ConfigViewMode,
} from "./settings.js";
export const FILE_TYPES = {
  IMAGE: "Image",
  VIDEO: "Video",
  AUDIO: "AudioFile",
  FOLDER: "Photos",
  POWERPOINT: "PowerPoint",
};
const ALERT = { ERROR: "error", WARNING: "warning" };
const TYPE_META: Record<string, { tag: string; label: string }> = {
  Video: { tag: "tag-video", label: "Video" },
  AudioFile: { tag: "tag-audio", label: "Audio" },
  Image: { tag: "tag-image", label: "Image" },
  Photos: { tag: "tag-photos", label: "Photos" },
  PowerPoint: { tag: "tag-ppt", label: "PowerPoint" },
};
const OPTION_META: Record<string, { icon: string; label: string }> = {
  cam: { icon: "video", label: "Camera" },
  mic: { icon: "mic", label: "Microphone" },
  loop: { icon: "repeat", label: "Loop" },
};

// Counts each time the editor is drawn, so a photo folder read that finishes after the
// user moved on can tell it is out of date.
let editorDrawId = 0;
type ConfigState = FolderView;
type ConfigFile = PlaylistItem["files"][number];

const configListView = document.getElementById("config-list-view")!;
const configPreviewScroll = document.getElementById("config-preview-scroll")!;
const configPreviewView = document.getElementById("config-preview-view")!;
const configListViewBtn = document.getElementById(
  "config-list-view-btn",
) as HTMLButtonElement;
const configPreviewViewBtn = document.getElementById(
  "config-preview-view-btn",
) as HTMLButtonElement;
const configViewToggle = document.getElementById("config-view-toggle")!;
const configTable = document.getElementById(
  "config-table",
) as HTMLTableSectionElement;
const saveConfigBtn = document.getElementById(
  "save-config-btn",
) as HTMLButtonElement;

// The edited config as first rendered after loading; Save is only enabled when the page differs.
// Kept across list/preview switches so unsaved edits still count as changes.
let shownConfig: EditedConfig | undefined;
let isRendering = false;

let currentConfigState: ConfigState | null = null;
let configViewMode = readConfigViewMode(localStorage);
showViewModeOnPage();

// Shows a folder in the editor. title is what the header calls it.
export function renderConfigPage(state: ConfigState, title: string) {
  currentConfigState = state;
  shownConfig = undefined;
  renderConfigTitle(title, state.folder, state.baseFile, state.isContainer);

  renderFolderAlerts(state.alerts);

  renderConfigContent();
}

// Empties the editor, for when there is no folder to show
export function clearConfigPage() {
  currentConfigState = null;
  shownConfig = undefined;
  isRendering = false;
  editorDrawId++;
  configTable.innerHTML = "";
  configPreviewView.innerHTML = "";
  for (const element of [
    configListView,
    configPreviewScroll,
    configViewToggle,
  ]) {
    element.classList.add("hidden");
  }
  renderFolderAlerts([]);
  document.getElementById("config-title")!.textContent = "";
  document.getElementById("config-title")!.title = "";
  document.getElementById("config-base")!.textContent = "";
  updateSaveButton();
}

function renderConfigContent() {
  if (!currentConfigState) return;

  editorDrawId++;
  configTable.innerHTML = "";
  configPreviewView.innerHTML = "";

  const configMap = new Map(currentConfigState.config);

  updateConfigViewButtons();
  // A container has no playlist of its own, so there is nothing to list
  const isContainer = currentConfigState.isContainer;
  if (isContainer) {
    showEditorMessage({
      icon: "folder-tree",
      title: "This folder groups playlists",
      body: "It has no playlist of its own. Open a playlist from the folders on the left, or use Create vMix Preset to build a preset for every playlist below this folder.",
    });
  } else {
    hideEditorMessage();
  }
  configViewToggle.classList.toggle("hidden", isContainer);
  configListView.classList.toggle(
    "hidden",
    isContainer || configViewMode !== "list",
  );
  configPreviewScroll.classList.toggle(
    "hidden",
    isContainer || configViewMode !== "preview",
  );
  configPreviewScroll.classList.toggle(
    "block",
    !isContainer && configViewMode === "preview",
  );
  // List view keeps a readable max width; the block grid uses the full width
  const configAlerts = document.getElementById("config-alerts")!;
  for (const cls of ["mx-auto", "w-full", "max-w-300"]) {
    configAlerts.classList.toggle(cls, configViewMode === "list");
  }

  isRendering = true;
  updateSaveButton();
  if (configViewMode === "preview") renderPreviewConfig(configMap);
  else renderListConfig(configMap);
  finishRendering();

  setupCamMicLogic();
  renderDynamicIcons();
}

function renderListConfig(configMap: Map<string, ItemOptions>) {
  let html = "";

  let i = 0;
  for (const { key, files, overlay } of currentConfigState!.items) {
    const types = files.map((f) => f.type);
    const optionsHtml = getOptionsHtml(key, types, configMap.get(key)!);

    const rowClass = i++ > 0 ? "group-start" : "";

    const tab = '<span class="mr-2 ml-1 text-ink-faint">↳</span>';
    files.forEach((file, fileIndex) => {
      html += `<tr class="${fileIndex === 0 ? rowClass : ""} hover:bg-ink/[0.03]">`;
      if (fileIndex === 0) {
        html += `<td rowspan="${files.length}" class="font-mono text-[13px] font-medium text-ink-subtle">${escapeHtml(key)}</td>`;
      }
      // Indent an overlay under its main file; a camera image's overlay has no file above it
      const isIndented = file.id === overlay?.id && files.length > 1;
      html += `<td class="break-words text-ink">${isIndented ? tab : ""}${escapeHtml(getFileName(file.path))}${getPlayButtonHtml(file, "btn btn-sm btn-ghost btn-icon ml-1 align-middle")}</td>`;
      html += `<td>${getFileTypeHtml(file.type, key)}</td>`;
      if (fileIndex === 0)
        html += `<td rowspan="${files.length}"><div class="flex flex-wrap items-center gap-1.5">${optionsHtml}</div></td>`;
      html += `</tr>`;
    });
  }

  configTable.innerHTML = html;
}

function renderPreviewConfig(configMap: Map<string, ItemOptions>) {
  const sections = currentConfigState!.items.map(
    ({ key, files, cameraOnTop }) => {
      const types = files.map((f) => f.type);
      const item = configMap.get(key)!;
      const optionsHtml = getOptionsHtml(key, types, item);
      const previewFiles = getPreviewFiles(files);
      const hasCameraBackground = item.cam;

      // Like a vMix input tile: a title bar (number and name) coloured by the first file's
      // type, the thumbnail, then the option buttons underneath.
      return `<section data-camera-on-top="${cameraOnTop}" class="panel flex flex-col overflow-hidden text-left [contain-intrinsic-size:auto_300px] [content-visibility:auto]">
                <div class="tile-bar ${TYPE_META[files[0]?.type]?.tag ?? ""}">
                    <span class="tile-num" title="Input ${escapeHtml(key)}">${escapeHtml(key)}</span>
                    <div class="min-w-0 flex-1 space-y-1">
                        ${files.map((file) => getPreviewFileHeaderHtml(file, key)).join("")}
                    </div>
                </div>
                <div class="mt-auto grid ${previewFiles.length > 1 ? "grid-cols-2 gap-px" : "grid-cols-1"} bg-line">
                    ${previewFiles
                      .map((file) =>
                        getPreviewPaneHtml(
                          file,
                          hasCameraBackground,
                          cameraOnTop,
                        ),
                      )
                      .join("")}
                </div>
                <div class="flex min-h-11 items-center justify-end gap-1.5 border-t border-line px-3 py-2">${optionsHtml}</div>
            </section>`;
    },
  );

  configPreviewView.innerHTML = sections.join("");
  const drawId = editorDrawId;
  fillTileThumbnails(drawId);
  const folderPanes = Array.from(
    configPreviewView.querySelectorAll<HTMLElement>(".thumb-folder"),
  );
  whenOnScreen(folderPanes, drawId, (visible) => {
    for (const pane of visible) void fillFolderTiles(pane, drawId);
  });
}

function getOptionsHtml(key: string, types: string[], item: ItemOptions) {
  let optionsHtml = "";

  optionsHtml += getBoolOptionHtml("cam", String(item.cam), key);
  optionsHtml += getBoolOptionHtml("mic", String(item.mic), key);

  if (types.includes(FILE_TYPES.AUDIO) || types.includes(FILE_TYPES.VIDEO)) {
    optionsHtml += getBoolOptionHtml("loop", String(item.loop), key);
    optionsHtml += getNumberOptionHtml(
      "%",
      numberText(item.volume),
      key,
      0,
      1000,
    );
  }
  if (
    types.includes(FILE_TYPES.FOLDER) ||
    types.includes(FILE_TYPES.POWERPOINT)
  ) {
    optionsHtml += getNumberOptionHtml(
      "s",
      numberText(item.seconds),
      key,
      1,
      1000,
    );
  }

  return optionsHtml;
}

// An emptied number field is kept as NaN until saved, so it renders empty again
function numberText(value: number) {
  return Number.isNaN(value) ? "" : String(value);
}

// Adds alerts found after the folder was shown, ahead of the ones it came with
export function addFolderAlerts(extra: Alert[]) {
  if (!currentConfigState) return;
  renderFolderAlerts([...extra, ...currentConfigState.alerts]);
}

function renderFolderAlerts(alerts: Alert[]) {
  const errorNum = alerts.filter((a) => a.type === ALERT.ERROR).length;
  const warningNum = alerts.filter((a) => a.type === ALERT.WARNING).length;

  const configReportSummary = document.getElementById("config-report-summary")!;
  const alertsListElement = document.getElementById("config-alerts-list")!;
  const configAlertsElement = document.getElementById("config-alerts")!;

  if (errorNum === 0 && warningNum === 0) {
    configAlertsElement.classList.add("hidden");
    configReportSummary.innerHTML = "";
    alertsListElement.innerHTML = ""; // Clear any previous alerts
  } else {
    configAlertsElement.classList.remove("hidden");
    configReportSummary.innerHTML = getReportSummaryHtml(errorNum, warningNum);
    alertsListElement.innerHTML = alerts.map(getAlertItemHtml).join("");
  }
}

function getFileName(path: string) {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.slice(-1)[0];
}

function renderConfigTitle(
  title: string,
  folder: string,
  baseFile: string | null,
  isContainer: boolean,
) {
  const titleElement = document.getElementById("config-title")!;
  const base = document.getElementById("config-base")!;

  titleElement.textContent = title;
  titleElement.title = folder;
  base.classList.toggle("hidden", isContainer);
  base.title = baseFile ?? "Base preset not found";
  base.textContent = `Base: ${baseFile ?? "Not found"}`;
}

function getFileUrl(path: string) {
  const encodedPath = path
    .replace(/\\/g, "/")
    .split("/")
    .map(encodeURIComponent)
    .join("/")
    .replace(/^([A-Za-z])%3A/, "$1:");

  return `file:///${encodedPath}`;
}

// Plays a video or audio file in the PC's default player, opens a PowerPoint in its
// default app, or shows a photo folder in File Explorer; images have nothing to open
function getPlayButtonHtml(file: ConfigFile, className: string) {
  const name = escapeHtml(getFileName(file.path));
  const path = escapeHtml(file.path);
  if (file.type === FILE_TYPES.VIDEO || file.type === FILE_TYPES.AUDIO)
    return `<button type="button" class="${className}" data-play-path="${path}" title="Play in the default player" aria-label="Play ${name}"><i data-lucide="play"></i></button>`;
  if (file.type === FILE_TYPES.POWERPOINT)
    return `<button type="button" class="${className}" data-play-path="${path}" title="Open in PowerPoint" aria-label="Open ${name}"><i data-lucide="presentation"></i></button>`;
  if (file.type === FILE_TYPES.FOLDER)
    return `<button type="button" class="${className}" data-open-folder-path="${path}" title="Show in File Explorer" aria-label="Show ${name} in File Explorer"><i data-lucide="folder-open"></i></button>`;
  return "";
}

function getPreviewFileHeaderHtml(file: ConfigFile, key: string) {
  const name = getFileName(file.path);

  return `<div class="flex min-w-0 items-center gap-2 text-[13px] font-medium">
        ${getFileTypeIconHtml(file.type, key)}
        <span class="min-w-0 flex-1 truncate" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
        ${getPlayButtonHtml(file, "tile-play")}
    </div>`;
}

function getFileTypeIconHtml(type: string, key: string) {
  const meta = TYPE_META[type];

  return `<span class="${key ? "config-type" : ""} tile-icon shrink-0" data-key="${key}" data-type="${type}" title="${meta?.label ?? type}" aria-label="${meta?.label ?? type}">
        <i data-lucide="${getPreviewIcon(type)}"></i>
    </span>`;
}

function getPreviewPaneHtml(
  file: ConfigFile,
  hasCameraBackground: boolean,
  cameraOnTop: boolean,
) {
  const name = escapeHtml(getFileName(file.path));
  const previewBackgroundClass = hasCameraBackground
    ? cameraOnTop
      ? "config-camera-preview-overlay"
      : "config-camera-preview-bg"
    : "bg-black";
  // What a tile falls back to when its thumbnail can't be shown
  const fallback = `data-file-type="${escapeHtml(file.type)}" data-file-name="${name}"`;
  const placeholder = '<div class="thumb-placeholder"></div>';

  if (file.type === FILE_TYPES.IMAGE || file.type === FILE_TYPES.POWERPOINT) {
    // The img gets its thumbnail from the cache, never the original. For a PowerPoint
    // that is its first slide, where this PC can render one; otherwise the icon shows.
    return `<div ${fallback} data-thumb-path="${escapeHtml(file.path)}" class="config-preview-media-pane thumb relative aspect-video flex items-center justify-center overflow-hidden ${previewBackgroundClass}">
            <img alt="${name}" class="thumb-fade max-h-full max-w-full object-contain" />
            ${placeholder}
        </div>`;
  }

  if (file.type === FILE_TYPES.VIDEO) {
    // Like an image, a video's tile gets its thumbnail from the cache; the video itself is
    // loaded only to capture a frame when the Windows one is black
    return `<div ${fallback} data-thumb-path="${escapeHtml(file.path)}" class="config-preview-media-pane thumb relative aspect-video flex items-center justify-center overflow-hidden ${previewBackgroundClass}">
            <img alt="${name}" class="thumb-fade max-h-full max-w-full object-contain" />
            ${placeholder}
        </div>`;
  }

  if (file.type === FILE_TYPES.FOLDER) {
    // The four tiles are filled in once the folder has been read
    return `<div ${fallback} data-folder-path="${escapeHtml(file.path)}" class="thumb-folder config-preview-media-pane grid aspect-video grid-cols-2 grid-rows-2 ${previewBackgroundClass}">
            ${Array.from({ length: 4 }, () => `<div class="thumb relative min-h-0 overflow-hidden">${placeholder}</div>`).join("")}
        </div>`;
  }

  return getIconTileHtml(file.type, name);
}

function getIconTileHtml(type: string, escapedName: string) {
  return `<div class="aspect-video flex flex-col items-center justify-center gap-2 bg-surface-2 p-3 text-ink-faint">
        <i data-lucide="${getPreviewIcon(type)}" class="h-10 w-10 stroke-[1.5]"></i>
        <span class="max-w-full truncate text-xs">${escapedName}</span>
    </div>`;
}

// Swaps a tile whose thumbnail can't be shown for today's icon
function showIconInstead(pane: HTMLElement) {
  // Already swapped, or the editor was redrawn
  if (!pane.isConnected) return;
  pane.outerHTML = getIconTileHtml(
    pane.dataset.fileType ?? "",
    pane.dataset.fileName ?? "",
  );
  renderIconsSoon();
}

// A single photo folder tile whose picture can't be shown gets the image icon, not an
// empty or broken cell
function showTileIcon(cell: Element) {
  cell.innerHTML =
    '<div class="flex h-full w-full items-center justify-center bg-surface-2 text-ink-faint"><i data-lucide="image" class="h-6 w-6 stroke-[1.5]"></i></div>';
  renderIconsSoon();
}

// Fades a thumbnail in over its placeholder
function showThumbnail(cell: Element) {
  cell.classList.add("is-ready");
}

function getThumbnailUrl(thumbnail: Thumbnail) {
  return `${getFileUrl(thumbnail.file)}?v=${thumbnail.version}`;
}

// Fills the images, PowerPoints and videos of the drawn items from the thumbnail cache, in
// one lookup. A video whose Windows frame is black is opened here to pick a frame, which
// is then cached.
function fillTileThumbnails(drawId: number) {
  const panes = Array.from(
    configPreviewView.querySelectorAll<HTMLElement>("[data-thumb-path]"),
  );
  const slotOf = new Map(
    panes.map((pane): [HTMLElement, ThumbnailSlot] => [
      pane,
      {
        path: pane.dataset.thumbPath!,
        show: (thumbnail) =>
          showImage(pane.querySelector("img")!, thumbnail, () =>
            showIconInstead(pane),
          ),
        fail: () => showIconInstead(pane),
        ...(pane.dataset.fileType === FILE_TYPES.VIDEO && {
          captureFrame: () => captureVideoFrame(pane.dataset.thumbPath!),
        }),
      },
    ]),
  );
  whenOnScreen(panes, drawId, (visible) => {
    void fillThumbnails(
      visible.map((pane) => slotOf.get(pane)!),
      window.api,
      () => drawId === editorDrawId,
    );
  });
}

// Calls fill with the panes as they scroll into view (a little before), each pane once, so a
// folder with hundreds of items only reads the thumbnails that are looked at. Stops with the
// drawing.
function whenOnScreen(
  panes: HTMLElement[],
  drawId: number,
  fill: (visible: HTMLElement[]) => void,
) {
  const observer = new IntersectionObserver(
    (entries) => {
      if (drawId !== editorDrawId) {
        observer.disconnect();
        return;
      }
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .map((entry) => entry.target as HTMLElement);
      for (const pane of visible) observer.unobserve(pane);
      if (visible.length > 0) fill(visible);
    },
    { root: document.getElementById("editor-scroll"), rootMargin: "200px" },
  );
  for (const pane of panes) observer.observe(pane);
}

function showImage(
  img: HTMLImageElement,
  thumbnail: Thumbnail,
  onFailure: () => void,
) {
  img.src = getThumbnailUrl(thumbnail);
  watchImage(img, onFailure);
}

function watchImage(img: HTMLImageElement, onFailure: () => void) {
  const cell = img.parentElement!;
  const done = () => (img.naturalWidth > 0 ? showThumbnail(cell) : onFailure());
  img.addEventListener("load", done, { once: true });
  img.addEventListener("error", onFailure, { once: true });
  if (img.complete) done();
}

async function fillFolderTiles(pane: HTMLElement, drawId: number) {
  const tiles = await loadFolderTiles(
    () => window.api.getFolderPreviewImages(pane.dataset.folderPath!),
    () => drawId === editorDrawId,
  );
  // A drawing that was replaced has nothing left to fill
  if (drawId !== editorDrawId) return;
  if (!tiles) {
    showIconInstead(pane);
    return;
  }

  const slots: ThumbnailSlot[] = [];
  let failed = 0;
  // When every picture fails the folder shows today's icon; otherwise only the failed
  // tiles do
  const tileFailed = (cell: Element) => {
    failed++;
    if (failed === slots.length) showIconInstead(pane);
    else showTileIcon(cell);
  };
  const cells = tileCells(tiles);
  Array.from(pane.children).forEach((cell, index) => {
    const { path: imagePath, more } = cells[index];
    if (!imagePath) {
      showThumbnail(cell);
      return;
    }
    const img = document.createElement("img");
    img.alt = "";
    img.className = "thumb-fade h-full w-full object-cover";
    cell.prepend(img);
    const fail = () => tileFailed(cell);
    slots.push({
      path: imagePath,
      show: (thumbnail) => showImage(img, thumbnail, fail),
      fail,
    });
    if (more > 0) {
      cell.insertAdjacentHTML(
        "beforeend",
        `<div class="thumb-count absolute inset-0 flex items-center justify-center bg-black/60 text-2xl font-semibold text-white">+${more}</div>`,
      );
    }
  });
  void fillThumbnails(slots, window.api, () => drawId === editorDrawId);
}

function getPreviewFiles(files: ConfigFile[]) {
  const hasVisual = files.some(
    (file) =>
      file.type === FILE_TYPES.IMAGE ||
      file.type === FILE_TYPES.FOLDER ||
      file.type === FILE_TYPES.POWERPOINT,
  );

  if (!hasVisual) return files;
  return files.filter((file) => file.type !== FILE_TYPES.AUDIO);
}

// A JPEG data URL of the first frame of the video that isn't black (see findNonBlackFrame),
// or null when the video can't be read or has no such frame
async function captureVideoFrame(videoPath: string): Promise<string | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "metadata";
  try {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("loadeddata", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("unreadable")), {
        once: true,
      });
      video.src = getFileUrl(videoPath);
    });
    if (video.videoWidth === 0 || video.videoHeight === 0) return null;
    // A video with only black frames to offer gets the icon, not a black thumbnail that
    // would look real; it is looked at again the next time the folder is opened
    const found = await findNonBlackFrame({
      duration: video.duration,
      isBlack: () => isVideoFrameBlack(video),
      seekTo: (seconds) => seekVideo(video, seconds),
    });
    if (!found) return null;
    const canvas = document.createElement("canvas");
    canvas.width = THUMBNAIL_WIDTH;
    canvas.height = scaledHeight(
      video.videoWidth,
      video.videoHeight,
      THUMBNAIL_WIDTH,
    );
    canvas
      .getContext("2d")
      ?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  } finally {
    // Stops the download of the rest of the video
    video.removeAttribute("src");
    video.load();
  }
}

function seekVideo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject();
    };
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = time;
  });
}

function isVideoFrameBlack(video: HTMLVideoElement) {
  if (video.videoWidth === 0 || video.videoHeight === 0) return false;

  const canvas = document.createElement("canvas");
  const width = 32;
  const height = scaledHeight(video.videoWidth, video.videoHeight, width);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;

  ctx.drawImage(video, 0, 0, width, height);
  return isBlackRgba(ctx.getImageData(0, 0, width, height).data);
}

function getPreviewIcon(type: string) {
  if (type === FILE_TYPES.IMAGE) return "image";
  if (type === FILE_TYPES.VIDEO) return "film";
  if (type === FILE_TYPES.AUDIO) return "music";
  if (type === FILE_TYPES.FOLDER) return "images";
  if (type === FILE_TYPES.POWERPOINT) return "presentation";
  return "file";
}

function getBoolOptionHtml(name: string, value: string, key: string) {
  if (key === "") return "";

  const meta = OPTION_META[name] ?? { icon: "circle", label: name };

  return `<label class="opt-toggle" title="${meta.label}" aria-label="${meta.label}">
            <input data-key="${key}" data-name="${name}" class="config-option" type="checkbox" ${value === "true" ? 'checked="checked"' : ""} />
            <span><i data-lucide="${meta.icon}"></i></span>
        </label>`;
}

function getNumberOptionHtml(
  name: string,
  value: string,
  key: string,
  min: number,
  max: number,
) {
  if (key === "") return "";

  return `<label class="input-affix ml-1 w-18" title="${name === "%" ? "Volume" : "Seconds per slide"}">
        <input data-key="${key}" data-name="${name}" type="number" min="${min}" max="${max}"
         class="config-option text-right tabular-nums" value="${value}" />
        <span class="input-affix-unit">${name}</span>
    </label>`;
}

function getFileTypeHtml(type: string, key: string) {
  const meta = TYPE_META[type];

  return `<span class="${key ? "config-type" : ""} tag tag-labeled-icon ${meta?.tag ?? ""}" data-key="${key}" data-type="${type}"><i data-lucide="${getPreviewIcon(type)}"></i>${meta?.label ?? type}</span>`;
}

function finishRendering() {
  isRendering = false;
  // The first render after loading is the baseline; list/preview switches keep it
  shownConfig ??= getEditedConfig();
  updateSaveButton();
}

// Whether leaving or reloading the page would lose edits; an invalid value counts as an edit
export function hasUnsavedChanges() {
  if (shownConfig === undefined || isRendering) return false;
  return isEdited(getEditedConfig(), shownConfig);
}

function updateSaveButton() {
  if (!currentConfigState) {
    saveConfigBtn.disabled = true;
    return;
  }
  saveConfigBtn.disabled =
    isRendering ||
    !canSave(
      currentConfigState,
      shownConfig === undefined || isEdited(getEditedConfig(), shownConfig),
    );
}

document
  .getElementById("config-page")!
  .addEventListener("input", updateSaveButton);
document
  .getElementById("config-page")!
  .addEventListener("change", updateSaveButton);

// The loaded item options with the page's fields applied
export function getEditedConfig(): EditedConfig {
  const typeTags: TypeTag[] = [];
  document.querySelectorAll<HTMLElement>(".config-type").forEach((elem) => {
    const { key, type } = elem.dataset;
    if (key && type) typeTags.push({ key, type });
  });

  const fields: OptionField[] = [];
  document
    .querySelectorAll<HTMLInputElement>(".config-option")
    .forEach((input) => {
      const { key, name } = input.dataset;
      if (key && name)
        fields.push({ key, name, checked: input.checked, value: input.value });
    });

  return applyEdits(currentConfigState?.config ?? [], typeTags, fields);
}

function setupCamMicLogic() {
  document
    .querySelectorAll<HTMLInputElement>('.config-option[data-name="cam"]')
    .forEach((cam) => {
      updatePreviewCameraBackground(cam);
      cam.addEventListener("change", () => updatePreviewCameraBackground(cam));
    });
}

function updatePreviewCameraBackground(cam: HTMLInputElement) {
  const section = cam.closest("section");
  if (!section) return;
  const cameraOnTop = section.dataset.cameraOnTop === "true";

  section
    .querySelectorAll<HTMLElement>(".config-preview-media-pane")
    .forEach((pane) => {
      pane.classList.toggle(
        "config-camera-preview-bg",
        cam.checked && !cameraOnTop,
      );
      pane.classList.toggle(
        "config-camera-preview-overlay",
        cam.checked && cameraOnTop,
      );
      pane.classList.toggle("bg-black", !cam.checked);
    });
}

// One listener for the play buttons of both views
for (const view of [configTable, configPreviewView]) {
  view.addEventListener("click", (event) => {
    const target = event.target as Element;
    const play = target.closest<HTMLElement>("[data-play-path]");
    if (play) void window.api.playMediaFile(play.dataset.playPath!);
    const folder = target.closest<HTMLElement>("[data-open-folder-path]");
    if (folder) void window.api.showFolder(folder.dataset.openFolderPath!);
  });
}

configListViewBtn.addEventListener("click", () => setConfigViewMode("list"));
configPreviewViewBtn.addEventListener("click", () =>
  setConfigViewMode("preview"),
);
function setConfigViewMode(mode: ConfigViewMode) {
  if (configViewMode === mode) return;

  if (currentConfigState) currentConfigState.config = getEditedConfig();
  configViewMode = mode;
  writeText(localStorage, STORAGE_KEYS.CONFIG_VIEW_MODE, mode);
  // Also with no folder open, so the next loading skeleton has the chosen shape
  showViewModeOnPage();
  renderConfigContent();
}

// The page's loading skeleton takes the shape of the view that is open
function showViewModeOnPage() {
  document.getElementById("config-page")!.dataset.view = configViewMode;
}

function updateConfigViewButtons() {
  showViewModeOnPage();
  configListViewBtn.classList.toggle("is-active", configViewMode === "list");
  configPreviewViewBtn.classList.toggle(
    "is-active",
    configViewMode === "preview",
  );
}

// Icons are drawn by a scan of the whole page, so tiles that fail one after another ask for
// one scan per frame instead of one each
let iconsScheduled = false;
function renderIconsSoon() {
  if (iconsScheduled) return;
  iconsScheduled = true;
  requestAnimationFrame(() => {
    iconsScheduled = false;
    renderDynamicIcons();
  });
}

function renderDynamicIcons() {
  (window as any).lucide?.createIcons();
}
