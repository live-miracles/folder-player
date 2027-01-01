import "./theme.js";
import {
  addFolderAlerts,
  clearConfigPage,
  getEditedConfig,
  hasUnsavedChanges,
  renderConfigPage,
} from "./config.js";
import { hideEditorMessage, showEditorMessage } from "./editor-message.js";
import { EventOverview } from "./overview-page.js";
import { openPreset, showPreset } from "./preset-actions.js";
import { countAlerts, createdTitle } from "./report.js";
import { failOpening, finishOpening, startOpening } from "./opening.js";
import {
  errorText,
  showErrorAlert,
  showSuccessAlert,
  escapeHtml,
  getAlertItemHtml,
  getReportSummaryHtml,
} from "./utils.js";
import type { Alert, FolderView, PresetReport } from "./types.js";
import {
  addRecentFolder as addRecent,
  groupRecentFolders,
  parseRecentFolders,
  removeRecentFolder as removeRecent,
  setRecentLast,
  type RecentFolder,
} from "./recent-folders.js";
import {
  baseName,
  folderKey,
  isInside,
  normalizeFolderPath,
  parentPath,
  relativeTitle,
  shortFileLabel,
} from "./paths.js";
import { FolderTree } from "./tree.js";
import {
  clampRecentHeight,
  clampSidebarWidth,
  readCollapsedGroups,
  readExpandedFolders,
  readFlag,
  readPresetSettings,
  readSize,
  readText,
  rememberExpanded,
  STORAGE_KEYS,
  toggleCollapsedGroup,
  writeFlag,
  writeText,
} from "./settings.js";

const RECENT_FOLDERS_LIMIT = 50;

// ===== Updates =====
const updateText = document.getElementById("update-text")!;
const updateBtn = document.getElementById("update-btn")!;
const updateDownloadBtn = document.getElementById("update-download-btn")!;
const updateDismissBtn = document.getElementById("update-dismiss-btn")!;
const updateProgress = document.getElementById(
  "update-progress",
) as HTMLProgressElement;
const updateToast = document.getElementById("update-toast")!;

function showToast() {
  updateToast.classList.remove("hidden");
}

window.api.onUpdateAvailable((version: string) => {
  showToast();
  updateText.innerText = `Version ${version} is ready to download.`;
  updateProgress.classList.add("hidden");
  updateBtn.classList.add("hidden");
  updateDownloadBtn.classList.remove("hidden");
  updateDismissBtn.classList.remove("hidden");
});

window.api.onUpdateProgress((p: number) => {
  updateProgress.value = p;
  updateText.innerText = "Downloading: " + p.toFixed(1) + "%";
});

window.api.onUpdateReady(() => {
  updateText.innerText = "Downloaded";
  updateProgress.classList.add("hidden");
  updateBtn.classList.remove("hidden");
  updateDownloadBtn.classList.add("hidden");
  updateDismissBtn.classList.add("hidden");
});

updateDownloadBtn.onclick = () => {
  updateText.innerText = "Downloading...";
  updateProgress.value = 0;
  updateProgress.classList.remove("hidden");
  updateDownloadBtn.classList.add("hidden");
  updateDismissBtn.classList.add("hidden");
  window.api.downloadUpdate();
};
updateDismissBtn.onclick = () => updateToast.classList.add("hidden");
updateBtn.onclick = () => window.api.installUpdate();

// ===== UI Elements =====
const appElement = document.getElementById("app")!;
const sidebar = document.getElementById("sidebar")!;
const sidebarResizer = document.getElementById("sidebar-resizer")!;
const sidebarToggleBtn = document.getElementById(
  "sidebar-toggle-btn",
) as HTMLButtonElement;
const recentSection = document.getElementById("recent-section")!;
const recentSplitter = document.getElementById("recent-splitter")!;
const recentToggle = document.getElementById(
  "recent-toggle",
) as HTMLButtonElement;
const recentList = document.getElementById("recent-folders-table")!;
const selectPlayFolderBtn = document.getElementById(
  "select-play-folder-btn",
) as HTMLButtonElement;
const closeFolderBtn = document.getElementById(
  "close-folder-btn",
) as HTMLButtonElement;

const presetSettingsDialog = document.getElementById(
  "preset-settings-dialog",
) as HTMLDialogElement;
const customParentFolderInput = document.getElementById(
  "custom-parent-folder-input",
) as HTMLInputElement;
const enableBusInput = document.getElementById(
  "enable-bus-input",
) as HTMLInputElement;
const collapseInputsInput = document.getElementById(
  "collapse-inputs-input",
) as HTMLInputElement;

const configPage = document.getElementById("config-page")!;
const saveConfigBtn = document.getElementById(
  "save-config-btn",
) as HTMLButtonElement;
const refreshConfigBtn = document.getElementById(
  "refresh-config-btn",
) as HTMLButtonElement;
const openFolderBtn = document.getElementById(
  "open-folder-btn",
) as HTMLButtonElement;
const generatePresetBtn = document.getElementById(
  "generate-preset-btn",
) as HTMLButtonElement;

const store = localStorage;

// ===== Sidebar layout =====
const SIDEBAR_KEY_STEP = 16;

function setSidebarWidth(width: number, remember = false) {
  const clamped = clampSidebarWidth(width, window.innerWidth);
  sidebar.style.width = `${clamped}px`;
  if (remember) writeText(store, STORAGE_KEYS.SIDEBAR_WIDTH, String(clamped));
}

function setSidebarCollapsed(collapsed: boolean) {
  appElement.classList.toggle("sidebar-collapsed", collapsed);
  const label = collapsed ? "Show sidebar (Ctrl+B)" : "Hide sidebar (Ctrl+B)";
  sidebarToggleBtn.title = label;
  sidebarToggleBtn.setAttribute("aria-label", label.replace(" (Ctrl+B)", ""));
  writeFlag(store, STORAGE_KEYS.SIDEBAR_COLLAPSED, collapsed);
}

sidebarToggleBtn.addEventListener("click", () =>
  setSidebarCollapsed(!appElement.classList.contains("sidebar-collapsed")),
);

// Calls onMove with the pointer position while the handle is dragged
function makeDraggable(
  handle: HTMLElement,
  onMove: (event: PointerEvent) => void,
  onEnd: () => void,
) {
  handle.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("is-dragging");
    document.body.style.userSelect = "none";
  });
  handle.addEventListener("pointermove", (event) => {
    if (handle.hasPointerCapture(event.pointerId)) onMove(event);
  });
  const end = (event: PointerEvent) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    handle.releasePointerCapture(event.pointerId);
    handle.classList.remove("is-dragging");
    document.body.style.userSelect = "";
    onEnd();
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

makeDraggable(
  sidebarResizer,
  (event) => setSidebarWidth(event.clientX),
  () =>
    writeText(
      store,
      STORAGE_KEYS.SIDEBAR_WIDTH,
      String(Math.round(sidebar.offsetWidth)),
    ),
);
sidebarResizer.addEventListener("keydown", (event) => {
  const step =
    event.key === "ArrowLeft"
      ? -SIDEBAR_KEY_STEP
      : event.key === "ArrowRight"
        ? SIDEBAR_KEY_STEP
        : 0;
  if (!step) return;
  event.preventDefault();
  setSidebarWidth(sidebar.offsetWidth + step, true);
});

const RECENT_KEY_STEP = 24;

function setRecentHeight(height: number, remember = false) {
  const clamped = clampRecentHeight(height, sidebar.clientHeight);
  recentSection.style.height = `${clamped}px`;
  if (remember) writeText(store, STORAGE_KEYS.RECENT_HEIGHT, String(clamped));
}

// A collapsed Recent folders list is only its heading
function setRecentCollapsed(collapsed: boolean) {
  recentSection.style.height = collapsed ? "auto" : "";
  recentList.classList.toggle("hidden", collapsed);
  recentSplitter.classList.toggle("is-hidden", collapsed);
  recentToggle.setAttribute("aria-expanded", String(!collapsed));
  recentToggle.querySelector("svg")?.classList.toggle("-rotate-90", collapsed);
  writeFlag(store, STORAGE_KEYS.RECENT_COLLAPSED, collapsed);
  if (!collapsed) {
    const saved = readSize(store, STORAGE_KEYS.RECENT_HEIGHT);
    recentSection.style.height = saved ? `${saved}px` : "38%";
    if (saved) setRecentHeight(saved);
  }
}

recentToggle.addEventListener("click", () =>
  setRecentCollapsed(recentToggle.getAttribute("aria-expanded") === "true"),
);
makeDraggable(
  recentSplitter,
  (event) => {
    // The section ends where the sidebar footer starts, so its height is the distance up to it
    const footerTop = recentSection.getBoundingClientRect().bottom;
    setRecentHeight(footerTop - event.clientY);
  },
  () =>
    writeText(
      store,
      STORAGE_KEYS.RECENT_HEIGHT,
      String(Math.round(recentSection.offsetHeight)),
    ),
);
recentSplitter.addEventListener("keydown", (event) => {
  const step =
    event.key === "ArrowUp"
      ? RECENT_KEY_STEP
      : event.key === "ArrowDown"
        ? -RECENT_KEY_STEP
        : 0;
  if (!step) return;
  event.preventDefault();
  setRecentHeight(recentSection.offsetHeight + step, true);
});

window.addEventListener("resize", () => setSidebarWidth(sidebar.offsetWidth));

// ===== Preset settings =====
enableBusInput.addEventListener("input", () => {
  writeText(store, STORAGE_KEYS.ENABLE_BUS, enableBusInput.value);
});
collapseInputsInput.addEventListener("input", () => {
  writeFlag(
    store,
    STORAGE_KEYS.COLLAPSE_INPUTS,
    collapseInputsInput.value === "1",
  );
});
customParentFolderInput.addEventListener("input", () => {
  writeText(
    store,
    STORAGE_KEYS.CUSTOM_PARENT_FOLDER,
    customParentFolderInput.value,
  );
});

document
  .getElementById("preset-settings-btn")!
  .addEventListener("click", () => presetSettingsDialog.showModal());

// ===== Recent folders =====
let recentFolders: RecentFolder[] = parseRecentFolders(
  readText(store, STORAGE_KEYS.RECENT_FOLDERS),
);
// Recent folders that could not be opened or reached, until they open again
const unreachable = new Set<string>();

function saveRecentFolders(folders: RecentFolder[]) {
  recentFolders = folders;
  writeText(store, STORAGE_KEYS.RECENT_FOLDERS, JSON.stringify(folders));
  renderRecentFolders();
}

function toggleGroup(key: string) {
  const collapsed = toggleCollapsedGroup(readCollapsedGroups(store), key);
  writeText(
    store,
    STORAGE_KEYS.RECENT_GROUPS_COLLAPSED,
    JSON.stringify([...collapsed]),
  );
  renderRecentFolders();
}

function renderRecentFolders() {
  recentList.innerHTML = "";
  document.getElementById("recent-folders-count")!.textContent =
    recentFolders.length ? String(recentFolders.length) : "";

  if (recentFolders.length === 0) {
    const empty = document.createElement("li");
    empty.className = "px-3 py-6 text-center text-[13px] text-ink-faint";
    empty.textContent = "Folders you open will show up here.";
    recentList.appendChild(empty);
    return;
  }

  const current = folderKey(contentFolder);
  const collapsedGroups = readCollapsedGroups(store);

  for (const group of groupRecentFolders(recentFolders)) {
    // A group of one is just its row; the header is for folders that share a base preset
    const hasHeader = group.folders.length > 1;
    const isCollapsed = hasHeader && collapsedGroups.has(group.key);

    if (hasHeader) {
      const header = document.createElement("li");
      const row = document.createElement("div");
      row.className = "tree-row mt-1";
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.setAttribute("aria-expanded", String(!isCollapsed));
      row.title = group.base ?? "No base preset found";
      row.innerHTML = `
                <i data-lucide="${isCollapsed ? "chevron-right" : "chevron-down"}" class="text-ink-faint"></i>
                <i data-lucide="file-cog" class="text-ink-faint"></i>
                <span class="min-w-0 flex-1 truncate text-xs font-medium text-ink-subtle"></span>
                <span class="text-xs text-ink-faint tabular-nums">${group.folders.length}</span>`;
      row.querySelector("span")!.textContent =
        group.base && group.location
          ? baseName(group.location)
          : "No base preset";
      row.addEventListener("click", () => toggleGroup(group.key));
      row.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        toggleGroup(group.key);
      });
      header.appendChild(row);
      recentList.appendChild(header);
    }
    if (isCollapsed) continue;

    for (const { folder, name, where } of group.folders) {
      const isCurrent = folderKey(folder) === current;
      const isUnreachable = unreachable.has(folderKey(folder));
      const entry = recentFolders.find(
        (e) => folderKey(e.folder) === folderKey(folder),
      )!;
      // Under a header, the location is only worth a line when it differs from the group's
      const parent = parentPath(folder);
      const showWhere =
        where !== null &&
        (!hasHeader ||
          !group.location ||
          (parent !== null && folderKey(parent) !== folderKey(group.location)));

      const li = document.createElement("li");
      const row = document.createElement("div");
      row.className = `group tree-row py-1 ${isCurrent ? "is-selected" : ""} ${isUnreachable ? "is-unreachable" : ""}`;
      row.style.paddingLeft = hasHeader ? "24px" : "8px";
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.title = isUnreachable ? `${folder}\nCan't reach this folder` : folder;
      row.innerHTML = `
                <i data-lucide="${isCurrent ? "folder-open" : "folder"}" class="${isCurrent ? "text-accent-ink" : "text-ink-faint"}"></i>
                <span class="min-w-0 flex-1">
                    <span class="block truncate ${isCurrent ? "text-ink" : ""}"></span>
                    ${showWhere ? '<span class="block truncate text-[11px] leading-4 text-ink-faint"></span>' : ""}
                </span>`;
      const lines = row.querySelectorAll<HTMLElement>(".block");
      lines[0].textContent = name;
      if (showWhere && lines[1]) lines[1].textContent = where;

      const open = () => void openRecent(entry);
      row.addEventListener("click", open);
      row.addEventListener("keydown", (event) => {
        if (
          event.target !== row ||
          (event.key !== "Enter" && event.key !== " ")
        )
          return;
        event.preventDefault();
        open();
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.className =
        "tree-action opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-danger";
      deleteBtn.title = "Remove from recent";
      deleteBtn.setAttribute("aria-label", "Remove from recent");
      deleteBtn.innerHTML = '<i data-lucide="x"></i>';
      deleteBtn.addEventListener("click", (event) => {
        event.stopPropagation(); // Prevent opening the folder
        saveRecentFolders(removeRecent(recentFolders, folder));
      });
      row.appendChild(deleteBtn);

      li.appendChild(row);
      recentList.appendChild(li);
    }
  }

  (window as any).lucide?.createIcons();
}

// Finds out which recent folders can't be reached, without holding up anything: a share that is
// switched off can take many seconds to answer
async function checkRecentReachability() {
  const queue = [...recentFolders];
  const worker = async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const key = folderKey(entry.folder);
      let exists = true;
      try {
        exists = await window.api.folderExists(entry.folder);
      } catch {
        exists = false;
      }
      if (exists) unreachable.delete(key);
      else unreachable.add(key);
      renderRecentFolders();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

// A recent folder opens where it was left: the playlist that was open inside it
async function openRecent(entry: RecentFolder) {
  const last =
    entry.last && isInside(entry.last, entry.folder) ? entry.last : "";
  if (last && (await openFolder(last)) !== "failed") return;
  await openFolder(entry.folder);
}

// ===== Folder tree =====
// The content folder is the root of the tree; the folder shown in the editor is inside it
let contentFolder = "";
let currentFolder = "";
let currentView: FolderView | null = null;
let loadToken = 0;
// The folder shown as the content folder before it was read, until its base preset says whether
// the content folder is a folder above it
let provisionalRoot = "";

const tree = new FolderTree(document.getElementById("folder-tree")!, {
  onSelect: (folder) => void openFolder(folder),
  onUp: (root) => goUpOneLevel(root),
  onExpandedChange: saveExpandedFolders,
  listSubfolders: (folder) => window.api.listSubfolders(folder),
});

// The open folders of each content folder, so they are open again next time
function saveExpandedFolders(paths: string[]) {
  if (!contentFolder) return;
  const all = rememberExpanded(
    readExpandedFolders(store),
    folderKey(contentFolder),
    paths,
  );
  writeText(store, STORAGE_KEYS.TREE_EXPANDED, JSON.stringify(all));
}

function getExpandedFolders(folder: string) {
  return readExpandedFolders(store)[folderKey(folder)] ?? [];
}

function setContentFolder(folder: string, isPlaylist = false) {
  contentFolder = normalizeFolderPath(folder);
  writeText(store, STORAGE_KEYS.PLAY_FOLDER, contentFolder);
  tree.setRoot(contentFolder, isPlaylist);
  closeFolderBtn.classList.toggle("hidden", !contentFolder);
  renderRecentFolders();
}

// Shows the folder above the content folder, with the open folder still selected
function goUpOneLevel(root: string) {
  const parent = parentPath(root);
  if (!parent) return;

  // What was open under the old content folder stays open under the new one
  const open = tree.getExpanded();
  setContentFolder(parent);
  void showInTree(currentFolder, parent, open);
}

// Opens the folders that were open before, then the way down to the folder, and selects it
async function showInTree(
  folder: string,
  root: string,
  alsoOpen: string[] = [],
) {
  await tree.restoreExpanded([...getExpandedFolders(root), ...alsoOpen]);
  if (!folder) return;
  await tree.reveal(folder);
  if (folderKey(folder) === folderKey(currentFolder)) tree.select(folder);
}

// ===== Opening folders =====
type OpenResult = "opened" | "cancelled" | "failed";

function setLoading(loading: boolean) {
  configPage.classList.toggle("is-loading", loading);
  configPage.setAttribute("aria-busy", String(loading));
}

// The playlists below a container, shown in place of the playlist editor
const eventOverview = new EventOverview({
  onOpen: (folder) => void openFolder(folder),
  onLoaded: updateActionButtons,
});

function updateActionButtons() {
  const isContainer = currentView?.isContainer === true;
  generatePresetBtn.disabled =
    !currentFolder || (isContainer && eventOverview.isEmpty());
  generatePresetBtn.title = isContainer
    ? "Create the vMix preset of every playlist below this folder"
    : "Create the vMix preset for this folder";
  document
    .getElementById("generate-one-label")!
    .classList.toggle("hidden", isContainer);
  document
    .getElementById("generate-all-label")!
    .classList.toggle("hidden", !isContainer);
  refreshConfigBtn.disabled = !currentFolder;
  openFolderBtn.disabled = !currentFolder;
}

function updateDirtyDot() {
  tree.setDirty(currentFolder && hasUnsavedChanges() ? currentFolder : "");
}
configPage.addEventListener("input", updateDirtyDot);
configPage.addEventListener("change", updateDirtyDot);

// Draws the open folder: its playlist, or the overview of the playlists below it
function renderFolder(folder: string, state: FolderView) {
  currentView = state;
  renderConfigPage(state, relativeTitle(contentFolder, folder));
  if (state.isContainer) void eventOverview.show(folder);
  else eventOverview.hide();
  updateActionButtons();
}

// Opens a folder in the editor: a folder inside the content folder keeps it and is shown in the
// tree, any other folder becomes the content folder. Asks before dropping unsaved edits.
async function openFolder(path: string, force = false): Promise<OpenResult> {
  const folder = normalizeFolderPath(path);
  if (!folder) return "failed";
  if (!force && currentView && folderKey(folder) === folderKey(currentFolder))
    return "opened";
  if (!(await confirmDiscardChanges())) return "cancelled";

  const token = ++loadToken;
  setLoading(true);
  const previousRoot = contentFolder;
  showSelectionAtOnce(folder, token);
  let state: FolderView;
  try {
    state = await window.api.getFolderState(folder);
  } catch (err) {
    if (token !== loadToken) return "cancelled";
    setLoading(false);
    unreachable.add(folderKey(folder));
    renderRecentFolders();
    restoreAfterFailedOpen(previousRoot);

    const message = errorText(err);
    showErrorAlert(`Could not open this folder.\n\n${message}`);
    if (!currentView) {
      showEditorMessage({
        icon: "unplug",
        title: "Can't open this folder",
        body: message,
        button: {
          label: "Try again",
          onClick: () => void openFolder(folder, true),
        },
      });
    }
    return "failed";
  }
  if (token !== loadToken) return "cancelled";

  setLoading(false);
  unreachable.delete(folderKey(folder));
  showFolder(folder, state);
  return "opened";
}

// The sidebar follows the click before anything is read
function showSelectionAtOnce(folder: string, token: number) {
  const start = startOpening({ contentFolder, provisionalRoot }, folder);
  provisionalRoot = start.provisionalRoot;
  if (!start.showAsRoot) {
    tree.select(folder);
    void tree.reveal(folder).then(() => {
      if (token === loadToken) tree.select(folder);
    });
    return;
  }
  setContentFolder(folder);
  tree.select(folder);
}

// A folder that could not be read leaves the sidebar as it was
function restoreAfterFailedOpen(previousRoot: string) {
  const fail = failOpening({ contentFolder, provisionalRoot }, previousRoot);
  provisionalRoot = fail.provisionalRoot;
  if (fail.restoreRoot !== null) {
    setContentFolder(fail.restoreRoot);
    void showInTree(currentFolder, fail.restoreRoot);
    return;
  }
  tree.select(currentFolder);
}

function showFolder(folder: string, state: FolderView) {
  const finish = finishOpening(
    { contentFolder, provisionalRoot },
    folder,
    state,
  );
  provisionalRoot = finish.provisionalRoot;
  if (finish.rootChanged) {
    setContentFolder(finish.contentFolder, finish.isPlaylist);
  }
  if (finish.recordRecent) {
    saveRecentFolders(
      addRecent(
        recentFolders,
        contentFolder,
        state.baseFile,
        RECENT_FOLDERS_LIMIT,
      ),
    );
  }
  saveRecentFolders(setRecentLast(recentFolders, contentFolder, folder));

  currentFolder = folder;
  renderFolder(folder, state);
  void showNestedPlaylistAlerts(folder, state);

  tree.markPlaylist(folder, state.hasConfig);
  tree.select(folder);
  updateDirtyDot();
  if (finish.rootChanged) void showInTree(folder, contentFolder);
  else void tree.reveal(folder).then(() => tree.select(folder));
}

// The folders inside a playlist that have a config file of their own are found after the
// playlist is shown: looking inside every folder is slow on a network share
async function showNestedPlaylistAlerts(folder: string, state: FolderView) {
  if (!state.hasConfig) return;
  let alerts: Alert[];
  try {
    alerts = await window.api.getNestedPlaylistAlerts(folder);
  } catch {
    return;
  }
  if (alerts.length === 0 || folderKey(folder) !== folderKey(currentFolder))
    return;
  if (currentView !== state) return;
  addFolderAlerts(alerts);
}

// Reloads the open folder from disk, after an edit or a refresh
async function reloadCurrentFolder() {
  if (!currentFolder) return;
  const folder = currentFolder;
  const state = await window.api.getFolderState(folder);
  // Another folder was opened, or this one was closed, while it was read
  if (folder !== currentFolder) return;
  renderFolder(folder, state);
  tree.markPlaylist(currentFolder, state.hasConfig);
  updateDirtyDot();
}

function showNoFolder() {
  currentFolder = "";
  currentView = null;
  clearConfigPage();
  eventOverview.hide();
  updateActionButtons();
  showEditorMessage({
    icon: "folder-open",
    title: "Choose a content folder",
    body: "Pick the folder of an event or of a single playlist. The folders in it appear on the left, and the folders you open are kept under Recent folders.",
    button: { label: "Browse…", onClick: () => void browseForFolder() },
  });
}

// Leaves no folder open, also the next time the app starts. Asks before dropping unsaved edits.
async function closeFolder() {
  if (!(await confirmDiscardChanges())) return;

  loadToken++; // a folder still being read must not open after this
  setLoading(false);
  provisionalRoot = "";
  showNoFolder();
  setContentFolder("");
  selectPlayFolderBtn.focus(); // the close button is hidden now
}
closeFolderBtn.addEventListener("click", () => void closeFolder());

// ===== Browse =====
async function browseForFolder() {
  selectPlayFolderBtn.disabled = true;

  try {
    const folder = await window.api.selectPlayFolder(
      contentFolder || currentFolder,
    );
    if (folder) await openFolder(folder);
  } catch (err) {
    showErrorAlert(err);
  } finally {
    selectPlayFolderBtn.disabled = false;
  }
}
selectPlayFolderBtn.addEventListener("click", () => void browseForFolder());

window.api.onOpenFolder((folder) => void openFolder(folder));

// ===== Page Zooming like in Chrome =====
const container = document.getElementById("zoom-ui") as HTMLDivElement;
const zoomLabel = document.getElementById("zoom-level") as HTMLSpanElement;
const btnIn = document.getElementById("zoom-in") as HTMLButtonElement;
const btnOut = document.getElementById("zoom-out") as HTMLButtonElement;

let hideTimer: number | null = null;

function show() {
  container.classList.remove("hidden");

  requestAnimationFrame(() => {
    container.classList.remove("opacity-0", "scale-90");
    container.classList.add("opacity-100", "scale-100");
  });

  if (hideTimer) clearTimeout(hideTimer);

  hideTimer = window.setTimeout(() => {
    container.classList.add("opacity-0");

    setTimeout(() => {
      container.classList.add("hidden");
    }, 200);
  }, 3000);
}

// Button handlers
btnIn.onclick = () => window.api.zoomIn();
btnOut.onclick = () => window.api.zoomOut();

// Listen to zoom updates
window.api.onChange((z: number) => {
  zoomLabel.textContent = `${Math.round(z * 100)}%`;
  show();
});

// Detect zoom key presses
window.addEventListener("keydown", (e) => {
  if (!e.ctrlKey && !e.metaKey) return;

  // Normalize keys
  const key = e.key;

  if (key.toLowerCase() === "b") {
    e.preventDefault();
    setSidebarCollapsed(!appElement.classList.contains("sidebar-collapsed"));
  }

  if (key.toLowerCase() === "s") {
    e.preventDefault();
    if (!document.querySelector("dialog[open]")) saveConfigBtn.click();
  }

  if (key === "=" || key === "+") {
    e.preventDefault();
    window.api.zoomIn();
  }

  if (key === "-") {
    e.preventDefault();
    window.api.zoomOut();
  }

  if (e.code === "Digit0" || e.code === "Numpad0") {
    e.preventDefault();
    window.api.zoomReset();
  }
});

// ===== Creating the preset =====

const createdOpenBtn = document.getElementById("created-open-btn")!;
const createdShowBtn = document.getElementById("created-show-btn")!;
let createdPreset: string | null = null;
createdOpenBtn.addEventListener("click", () => {
  if (createdPreset) void openPreset(createdPreset);
});
createdShowBtn.addEventListener("click", () => {
  if (createdPreset) void showPreset(createdPreset);
});
document.getElementById("home-alerts-list")!.addEventListener("click", (e) => {
  const button = (e.target as Element).closest<HTMLElement>(
    "[data-preset-file]",
  );
  if (button) void openPreset(button.dataset.presetFile!);
});

// A folder in the window shown after Create: what was written, and its report
function getCreatedRowHtml(report: PresetReport, canOpen: boolean) {
  const { errors, warnings } = countAlerts(report.alerts);
  const title = report.presetFile ?? report.folder;
  const base = report.baseFile
    ? `Base: ${shortFileLabel(report.baseFile)}`
    : "Base preset not found";
  const openHtml =
    canOpen && report.presetFile
      ? `<button type="button" class="btn btn-sm" data-preset-file="${escapeHtml(report.presetFile)}"><i data-lucide="external-link"></i>Open in vMix</button>`
      : "";
  const alertsHtml = report.alerts.length
    ? `<ul class="mt-3 space-y-2.5 border-t border-line pt-3">${report.alerts.map(getAlertItemHtml).join("")}</ul>`
    : "";
  return `<div class="rounded-xl border border-line bg-surface-2 p-4">
      <div class="flex items-center justify-between gap-4">
        <div class="min-w-0">
          <h3 class="truncate font-semibold" title="${escapeHtml(title)}">${escapeHtml(baseName(title))}</h3>
          ${report.playlist ? `<p class="mt-0.5 truncate text-xs text-ink-subtle" title="${escapeHtml(report.baseFile ?? "")}">${escapeHtml(base)}</p>` : ""}
        </div>
        <div class="flex shrink-0 items-center gap-3">${canOpen ? getReportSummaryHtml(errors, warnings) : ""}${openHtml}</div>
      </div>
      ${alertsHtml}
    </div>`;
}

// Generates the preset(s) for the folder with the preset settings and shows the report. Errors
// are shown here too.
async function generatePreset(folderPath: string) {
  const enableBus = enableBusInput.value;
  const collapse = collapseInputsInput.value === "1";
  const customParentFolder = customParentFolderInput.value.trim();
  try {
    const reports = await window.api.createPreset(
      folderPath,
      enableBus,
      collapse,
      customParentFolder,
    );

    const alertsList = document.getElementById("home-alerts-list")!;
    alertsList.innerHTML = ""; // Clear previous alerts

    const playlists = reports.filter((report) => report.playlist);
    if (playlists.length === 0) {
      showErrorAlert(
        "No playlist found in this folder. Open a folder of numbered media and create its preset, or one that has a `folder-player.vfp` config file.",
      );
      return;
    }

    document.getElementById("preset-creation-summary")!.textContent =
      createdTitle(reports);
    const total = countAlerts(reports.flatMap((report) => report.alerts));
    document.getElementById("preset-report-summary")!.innerHTML =
      getReportSummaryHtml(total.errors, total.warnings);

    // One preset is opened from the foot of the window, several from their own rows
    const created = reports.flatMap((report) => report.presetFile ?? []);
    createdPreset = created.length === 1 ? created[0] : null;
    for (const button of [createdOpenBtn, createdShowBtn])
      button.classList.toggle("hidden", createdPreset === null);
    alertsList.innerHTML = reports
      .map((report) => getCreatedRowHtml(report, created.length > 1))
      .join("");

    (window as any).lucide?.createIcons();

    (document.getElementById("create-preset-alerts") as any).showModal();
    (createdPreset
      ? createdOpenBtn
      : document.getElementById("created-close-btn")!
    ).focus();
  } catch (err) {
    showErrorAlert(err);
  }
}

// ===== Editor buttons =====
// Shows the modal dialog and resolves true when its form closes with `acceptValue`; Escape and
// every other button resolve false.
function askDialog(dialogId: string, acceptValue: string): Promise<boolean> {
  const dialog = document.getElementById(dialogId) as HTMLDialogElement;

  return new Promise((resolve) => {
    dialog.returnValue = "";
    dialog.addEventListener(
      "close",
      () => resolve(dialog.returnValue === acceptValue),
      { once: true },
    );
    dialog.showModal();
  });
}

// True when nothing is unsaved or the user chooses to discard it; Escape keeps editing
function confirmDiscardChanges(): Promise<boolean> {
  if (!hasUnsavedChanges()) return Promise.resolve(true);
  return askDialog("discard-changes-dialog", "discard");
}

// True when the user agrees to save the unsaved changes before the preset is created; Escape cancels
function confirmSaveBeforePreset(): Promise<boolean> {
  return askDialog("save-before-preset-dialog", "save");
}

async function refreshConfig() {
  if (!currentFolder) return;
  if (!(await confirmDiscardChanges())) return;

  refreshConfigBtn.disabled = true;
  try {
    await reloadCurrentFolder();
    // The folders inside it and beside it may have changed too
    tree.reload(currentFolder);
    const parent = parentPath(currentFolder);
    if (parent && isInside(parent, contentFolder)) tree.reload(parent);
  } catch (err) {
    showErrorAlert(err);
  } finally {
    refreshConfigBtn.disabled = !currentFolder;
  }
}

refreshConfigBtn.addEventListener("click", () => void refreshConfig());
openFolderBtn.addEventListener(
  "click",
  () => void window.api.showFolder(currentFolder),
);

// Saves the edited config and reloads the page from the file. False when the save failed.
async function saveConfig(folderPath: string) {
  saveConfigBtn.disabled = true;
  try {
    const config = getEditedConfig();
    await window.api.saveFolderConfig({ folderPath, config });
    showSuccessAlert("Config Saved");
    // Reload so the saved options, alerts and Save button state all reflect the file
    await reloadCurrentFolder();
    return true;
  } catch (err) {
    showErrorAlert(err);
    saveConfigBtn.disabled = false;
    return false;
  }
}

saveConfigBtn.addEventListener("click", () => {
  if (currentFolder) void saveConfig(currentFolder);
});

// Saves unsaved edits first (after the user agrees), so the preset is built from what the page
// shows. A folder with no edits is not saved: building a container must not write a config file
// into it.
async function saveAndGeneratePreset() {
  if (!currentFolder) return;
  const folderPath = currentFolder;

  generatePresetBtn.disabled = true;
  try {
    if (hasUnsavedChanges()) {
      if (!(await confirmSaveBeforePreset())) return;
      if (!(await saveConfig(folderPath))) return;
    }
    await generatePreset(folderPath);
    // The preset's status changed, and a new folder got a config file, so it is a playlist now
    if (folderKey(currentFolder) === folderKey(folderPath)) {
      await reloadCurrentFolder().catch(() => {});
    }
  } finally {
    updateActionButtons();
  }
}

generatePresetBtn.addEventListener("click", () => void saveAndGeneratePreset());

// ===== Start =====
function init() {
  const preset = readPresetSettings(store);
  enableBusInput.value = preset.enableBus;
  collapseInputsInput.value = preset.collapseInputs ? "1" : "0";
  customParentFolderInput.value = preset.customParentFolder;

  const savedWidth = readSize(store, STORAGE_KEYS.SIDEBAR_WIDTH);
  if (savedWidth) setSidebarWidth(savedWidth);
  setSidebarCollapsed(readFlag(store, STORAGE_KEYS.SIDEBAR_COLLAPSED));
  setRecentCollapsed(readFlag(store, STORAGE_KEYS.RECENT_COLLAPSED));

  const saved =
    readText(store, STORAGE_KEYS.PLAY_FOLDER) ?? recentFolders[0]?.folder ?? "";
  renderRecentFolders();
  void checkRecentReachability();

  if (saved) setContentFolder(saved);
  else showNoFolder();

  // The app may have been started by opening a folder-player.vfp file; otherwise open the
  // content folder it was left on
  void window.api.getLaunchFolder().then((launched) => {
    const folder = launched ?? saved;
    if (folder) void openFolder(folder);
  });
}

hideEditorMessage();
init();
