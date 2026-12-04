import './theme.js';
import { clearConfigPage, getEditedConfig, hasUnsavedChanges, renderConfigPage } from './config.js';
import { hideEditorMessage, showEditorMessage } from './editor-message.js';
import {
    showErrorAlert,
    showSuccessAlert,
    escapeHtml,
    getAlertItemHtml,
    getReportSummaryHtml,
} from './utils.js';
import type { FolderView } from './types.js';
import {
    addRecentFolder as addRecent,
    groupRecentFolders,
    parseRecentFolders,
    removeRecentFolder as removeRecent,
    setRecentLast,
    type RecentFolder,
} from './recent-folders.js';
import {
    baseName,
    chooseContentFolder,
    folderKey,
    isInside,
    normalizeFolderPath,
    parentPath,
    relativeTitle,
} from './paths.js';
import { FolderTree } from './tree.js';

const RECENT_FOLDERS_LIMIT = 50;

// ===== Updates =====
const updateText = document.getElementById('update-text')!;
const updateBtn = document.getElementById('update-btn')!;
const updateDownloadBtn = document.getElementById('update-download-btn')!;
const updateDismissBtn = document.getElementById('update-dismiss-btn')!;
const updateProgress = document.getElementById('update-progress') as HTMLProgressElement;
const updateToast = document.getElementById('update-toast')!;

function showToast() {
    updateToast.classList.remove('hidden');
}

window.api.onUpdateAvailable((version: string) => {
    showToast();
    updateText.innerText = `Version ${version} is ready to download.`;
    updateProgress.classList.add('hidden');
    updateBtn.classList.add('hidden');
    updateDownloadBtn.classList.remove('hidden');
    updateDismissBtn.classList.remove('hidden');
});

window.api.onUpdateProgress((p: number) => {
    updateProgress.value = p;
    updateText.innerText = 'Downloading: ' + p.toFixed(1) + '%';
});

window.api.onUpdateReady(() => {
    updateText.innerText = 'Downloaded';
    updateProgress.classList.add('hidden');
    updateBtn.classList.remove('hidden');
    updateDownloadBtn.classList.add('hidden');
    updateDismissBtn.classList.add('hidden');
});

updateDownloadBtn.onclick = () => {
    updateText.innerText = 'Downloading...';
    updateProgress.value = 0;
    updateProgress.classList.remove('hidden');
    updateDownloadBtn.classList.add('hidden');
    updateDismissBtn.classList.add('hidden');
    window.api.downloadUpdate();
};
updateDismissBtn.onclick = () => updateToast.classList.add('hidden');
updateBtn.onclick = () => window.api.installUpdate();

// ===== UI Elements =====
const appElement = document.getElementById('app')!;
const sidebar = document.getElementById('sidebar')!;
const sidebarResizer = document.getElementById('sidebar-resizer')!;
const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn') as HTMLButtonElement;
const recentSection = document.getElementById('recent-section')!;
const recentSplitter = document.getElementById('recent-splitter')!;
const recentToggle = document.getElementById('recent-toggle') as HTMLButtonElement;
const recentList = document.getElementById('recent-folders-table')!;
const selectPlayFolderBtn = document.getElementById('select-play-folder-btn') as HTMLButtonElement;

const presetSettingsDialog = document.getElementById('preset-settings-dialog') as HTMLDialogElement;
const customParentFolderInput = document.getElementById(
    'custom-parent-folder-input',
) as HTMLInputElement;
const enableBusInput = document.getElementById('enable-bus-input') as HTMLInputElement;
const collapseInputsInput = document.getElementById('collapse-inputs-input') as HTMLInputElement;

const configPage = document.getElementById('config-page')!;
const saveConfigBtn = document.getElementById('save-config-btn') as HTMLButtonElement;
const refreshConfigBtn = document.getElementById('refresh-config-btn') as HTMLButtonElement;
const generatePresetBtn = document.getElementById('generate-preset-btn') as HTMLButtonElement;

// ===== Local Storage =====
const STORAGE_KEYS = {
    ENABLE_BUS: 'enableBus',
    COLLAPSE_INPUTS: 'collapseInputs',
    // The content folder, which is the root of the folder tree
    PLAY_FOLDER: 'playFolder',
    CUSTOM_PARENT_FOLDER: 'customParentFolder',
    RECENT_FOLDERS: 'recentFolders',
    SIDEBAR_WIDTH: 'sidebarWidth',
    SIDEBAR_COLLAPSED: 'sidebarCollapsed',
    RECENT_COLLAPSED: 'recentCollapsed',
    RECENT_HEIGHT: 'recentHeight',
    RECENT_GROUPS_COLLAPSED: 'recentGroupsCollapsed',
    TREE_EXPANDED: 'treeExpanded',
};

function readStorage(key: string) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeStorage(key: string, value: string) {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Storage is full or unavailable: the setting is just not remembered
    }
}

function readJson<T>(key: string, fallback: T): T {
    try {
        return JSON.parse(readStorage(key) ?? '') as T;
    } catch {
        return fallback;
    }
}

// ===== Sidebar layout =====
const SIDEBAR_MIN_WIDTH = 200;
const SIDEBAR_MAX_WIDTH = 560;
const SIDEBAR_KEY_STEP = 16;

function clamp(value: number, min: number, max: number) {
    return Math.min(Math.max(value, min), Math.max(min, max));
}

// The editor needs room for its buttons, so the sidebar never takes more than the window less 400px
function setSidebarWidth(width: number, remember = false) {
    const clamped = clamp(
        Math.round(width),
        SIDEBAR_MIN_WIDTH,
        Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - 400),
    );
    sidebar.style.width = `${clamped}px`;
    if (remember) writeStorage(STORAGE_KEYS.SIDEBAR_WIDTH, String(clamped));
    return clamped;
}

function setSidebarCollapsed(collapsed: boolean) {
    appElement.classList.toggle('sidebar-collapsed', collapsed);
    const label = collapsed ? 'Show sidebar (Ctrl+B)' : 'Hide sidebar (Ctrl+B)';
    sidebarToggleBtn.title = label;
    sidebarToggleBtn.setAttribute('aria-label', label.replace(' (Ctrl+B)', ''));
    writeStorage(STORAGE_KEYS.SIDEBAR_COLLAPSED, collapsed ? '1' : '0');
}

sidebarToggleBtn.addEventListener('click', () =>
    setSidebarCollapsed(!appElement.classList.contains('sidebar-collapsed')),
);

// Calls onMove with the pointer position while the handle is dragged
function makeDraggable(
    handle: HTMLElement,
    onMove: (event: PointerEvent) => void,
    onEnd: () => void,
) {
    handle.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        handle.classList.add('is-dragging');
        document.body.style.userSelect = 'none';
    });
    handle.addEventListener('pointermove', (event) => {
        if (handle.hasPointerCapture(event.pointerId)) onMove(event);
    });
    const end = (event: PointerEvent) => {
        if (!handle.hasPointerCapture(event.pointerId)) return;
        handle.releasePointerCapture(event.pointerId);
        handle.classList.remove('is-dragging');
        document.body.style.userSelect = '';
        onEnd();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
}

makeDraggable(
    sidebarResizer,
    (event) => setSidebarWidth(event.clientX),
    () => writeStorage(STORAGE_KEYS.SIDEBAR_WIDTH, String(Math.round(sidebar.offsetWidth))),
);
sidebarResizer.addEventListener('keydown', (event) => {
    const step =
        event.key === 'ArrowLeft'
            ? -SIDEBAR_KEY_STEP
            : event.key === 'ArrowRight'
              ? SIDEBAR_KEY_STEP
              : 0;
    if (!step) return;
    event.preventDefault();
    setSidebarWidth(sidebar.offsetWidth + step, true);
});

const RECENT_MIN_HEIGHT = 90;
const RECENT_KEY_STEP = 24;

function setRecentHeight(height: number, remember = false) {
    const clamped = clamp(Math.round(height), RECENT_MIN_HEIGHT, sidebar.clientHeight - 300);
    recentSection.style.height = `${clamped}px`;
    if (remember) writeStorage(STORAGE_KEYS.RECENT_HEIGHT, String(clamped));
}

// A collapsed Recent folders list is only its heading
function setRecentCollapsed(collapsed: boolean) {
    recentSection.style.height = collapsed ? 'auto' : '';
    recentList.classList.toggle('hidden', collapsed);
    recentSplitter.classList.toggle('is-hidden', collapsed);
    recentToggle.setAttribute('aria-expanded', String(!collapsed));
    recentToggle.querySelector('svg')?.classList.toggle('-rotate-90', collapsed);
    writeStorage(STORAGE_KEYS.RECENT_COLLAPSED, collapsed ? '1' : '0');
    if (!collapsed) {
        const saved = Number(readStorage(STORAGE_KEYS.RECENT_HEIGHT));
        recentSection.style.height = saved > 0 ? `${saved}px` : '38%';
        if (saved > 0) setRecentHeight(saved);
    }
}

recentToggle.addEventListener('click', () =>
    setRecentCollapsed(recentToggle.getAttribute('aria-expanded') === 'true'),
);
makeDraggable(
    recentSplitter,
    (event) => {
        // The section ends where the sidebar footer starts, so its height is the distance up to it
        const footerTop = recentSection.getBoundingClientRect().bottom;
        setRecentHeight(footerTop - event.clientY);
    },
    () => writeStorage(STORAGE_KEYS.RECENT_HEIGHT, String(Math.round(recentSection.offsetHeight))),
);
recentSplitter.addEventListener('keydown', (event) => {
    const step =
        event.key === 'ArrowUp'
            ? RECENT_KEY_STEP
            : event.key === 'ArrowDown'
              ? -RECENT_KEY_STEP
              : 0;
    if (!step) return;
    event.preventDefault();
    setRecentHeight(recentSection.offsetHeight + step, true);
});

window.addEventListener('resize', () => setSidebarWidth(sidebar.offsetWidth));

// ===== Preset settings =====
enableBusInput.addEventListener('input', () => {
    writeStorage(STORAGE_KEYS.ENABLE_BUS, enableBusInput.value);
});
collapseInputsInput.addEventListener('input', () => {
    writeStorage(STORAGE_KEYS.COLLAPSE_INPUTS, collapseInputsInput.value);
});
customParentFolderInput.addEventListener('input', () => {
    writeStorage(STORAGE_KEYS.CUSTOM_PARENT_FOLDER, customParentFolderInput.value);
});

document
    .getElementById('preset-settings-btn')!
    .addEventListener('click', () => presetSettingsDialog.showModal());

// ===== Recent folders =====
let recentFolders: RecentFolder[] = parseRecentFolders(readStorage(STORAGE_KEYS.RECENT_FOLDERS));
// Recent folders that could not be opened or reached, until they open again
const unreachable = new Set<string>();

function saveRecentFolders(folders: RecentFolder[]) {
    recentFolders = folders;
    writeStorage(STORAGE_KEYS.RECENT_FOLDERS, JSON.stringify(folders));
    renderRecentFolders();
}

function getCollapsedGroups() {
    return new Set(readJson<string[]>(STORAGE_KEYS.RECENT_GROUPS_COLLAPSED, []));
}

function toggleGroup(key: string) {
    const collapsed = getCollapsedGroups();
    if (!collapsed.delete(key)) collapsed.add(key);
    writeStorage(STORAGE_KEYS.RECENT_GROUPS_COLLAPSED, JSON.stringify([...collapsed]));
    renderRecentFolders();
}

function renderRecentFolders() {
    recentList.innerHTML = '';
    document.getElementById('recent-folders-count')!.textContent = recentFolders.length
        ? String(recentFolders.length)
        : '';

    if (recentFolders.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'px-3 py-6 text-center text-[13px] text-ink-faint';
        empty.textContent = 'Folders you open will show up here.';
        recentList.appendChild(empty);
        return;
    }

    const current = folderKey(contentFolder);
    const collapsedGroups = getCollapsedGroups();

    for (const group of groupRecentFolders(recentFolders)) {
        // A group of one is just its row; the header is for folders that share a base preset
        const hasHeader = group.folders.length > 1;
        const isCollapsed = hasHeader && collapsedGroups.has(group.key);

        if (hasHeader) {
            const header = document.createElement('li');
            const row = document.createElement('div');
            row.className = 'tree-row mt-1';
            row.tabIndex = 0;
            row.setAttribute('role', 'button');
            row.setAttribute('aria-expanded', String(!isCollapsed));
            row.title = group.base ?? 'No base preset found';
            row.innerHTML = `
                <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}" class="text-ink-faint"></i>
                <i data-lucide="file-cog" class="text-ink-faint"></i>
                <span class="min-w-0 flex-1 truncate text-xs font-medium text-ink-subtle"></span>
                <span class="text-xs text-ink-faint tabular-nums">${group.folders.length}</span>`;
            row.querySelector('span')!.textContent =
                group.base && group.location ? baseName(group.location) : 'No base preset';
            row.addEventListener('click', () => toggleGroup(group.key));
            row.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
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
            const entry = recentFolders.find((e) => folderKey(e.folder) === folderKey(folder))!;
            // Under a header, the location is only worth a line when it differs from the group's
            const parent = parentPath(folder);
            const showWhere =
                where !== null &&
                (!hasHeader ||
                    !group.location ||
                    (parent !== null && folderKey(parent) !== folderKey(group.location)));

            const li = document.createElement('li');
            const row = document.createElement('div');
            row.className = `group tree-row py-1 ${isCurrent ? 'is-selected' : ''} ${isUnreachable ? 'is-unreachable' : ''}`;
            row.style.paddingLeft = hasHeader ? '24px' : '8px';
            row.tabIndex = 0;
            row.setAttribute('role', 'button');
            row.title = isUnreachable ? `${folder}\nCan't reach this folder` : folder;
            row.innerHTML = `
                <i data-lucide="${isCurrent ? 'folder-open' : 'folder'}" class="${isCurrent ? 'text-accent-ink' : 'text-ink-faint'}"></i>
                <span class="min-w-0 flex-1">
                    <span class="block truncate ${isCurrent ? 'text-ink' : ''}"></span>
                    ${showWhere ? '<span class="block truncate text-[11px] leading-4 text-ink-faint"></span>' : ''}
                </span>`;
            const lines = row.querySelectorAll<HTMLElement>('.block');
            lines[0]!.textContent = name;
            if (showWhere && lines[1]) lines[1].textContent = where;

            const open = () => void openRecent(entry);
            row.addEventListener('click', open);
            row.addEventListener('keydown', (event) => {
                if (event.target !== row || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                open();
            });

            const deleteBtn = document.createElement('button');
            deleteBtn.className =
                'tree-action opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-danger';
            deleteBtn.title = 'Remove from recent';
            deleteBtn.setAttribute('aria-label', 'Remove from recent');
            deleteBtn.innerHTML = '<i data-lucide="x"></i>';
            deleteBtn.addEventListener('click', (event) => {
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
    const last = entry.last && isInside(entry.last, entry.folder) ? entry.last : '';
    if (last && (await openFolder(last)) !== 'failed') return;
    await openFolder(entry.folder);
}

// ===== Folder tree =====
// The content folder is the root of the tree; the folder shown in the editor is inside it
let contentFolder = '';
let currentFolder = '';
let currentView: FolderView | null = null;
let loadToken = 0;

const tree = new FolderTree(document.getElementById('folder-tree')!, {
    onSelect: (folder) => void openFolder(folder),
    onUp: (root) => goUpOneLevel(root),
    onExpandedChange: saveExpandedFolders,
    listSubfolders: (folder) => window.api.listSubfolders(folder),
});

// The open folders of each content folder, so they are open again next time
function saveExpandedFolders(paths: string[]) {
    if (!contentFolder) return;
    const all = readJson<Record<string, string[]>>(STORAGE_KEYS.TREE_EXPANDED, {});
    const key = folderKey(contentFolder);
    delete all[key]; // moves it last, so the oldest content folders are dropped first
    if (paths.length > 0) all[key] = paths.slice(0, 300);
    const keys = Object.keys(all);
    for (const old of keys.slice(0, Math.max(0, keys.length - 30))) delete all[old];
    writeStorage(STORAGE_KEYS.TREE_EXPANDED, JSON.stringify(all));
}

function getExpandedFolders(folder: string) {
    return (
        readJson<Record<string, string[]>>(STORAGE_KEYS.TREE_EXPANDED, {})[folderKey(folder)] ?? []
    );
}

function setContentFolder(folder: string, isPlaylist = false) {
    contentFolder = normalizeFolderPath(folder);
    writeStorage(STORAGE_KEYS.PLAY_FOLDER, contentFolder);
    tree.setRoot(contentFolder, isPlaylist);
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
async function showInTree(folder: string, root: string, alsoOpen: string[] = []) {
    await tree.restoreExpanded([...getExpandedFolders(root), ...alsoOpen]);
    if (!folder) return;
    await tree.reveal(folder);
    if (folderKey(folder) === folderKey(currentFolder)) tree.select(folder);
}

// ===== Opening folders =====
type OpenResult = 'opened' | 'cancelled' | 'failed';

function setLoading(loading: boolean) {
    configPage.classList.toggle('is-loading', loading);
    configPage.setAttribute('aria-busy', String(loading));
}

function updateActionButtons() {
    generatePresetBtn.disabled = !currentFolder;
    refreshConfigBtn.disabled = !currentFolder;
}

function updateDirtyDot() {
    tree.setDirty(currentFolder && hasUnsavedChanges() ? currentFolder : '');
}
configPage.addEventListener('input', updateDirtyDot);
configPage.addEventListener('change', updateDirtyDot);

function errorText(err: unknown) {
    return String(err instanceof Error ? err.message : err).replace(
        /^Error invoking remote method '[^']+': (Error: )?/,
        '',
    );
}

// Opens a folder in the editor: a folder inside the content folder keeps it and is shown in the
// tree, any other folder becomes the content folder. Asks before dropping unsaved edits.
async function openFolder(path: string, force = false): Promise<OpenResult> {
    const folder = normalizeFolderPath(path);
    if (!folder) return 'failed';
    if (!force && currentView && folderKey(folder) === folderKey(currentFolder)) return 'opened';
    if (!(await confirmDiscardChanges())) return 'cancelled';

    const token = ++loadToken;
    setLoading(true);
    let state: FolderView;
    try {
        state = await window.api.getFolderState(folder);
    } catch (err) {
        if (token !== loadToken) return 'cancelled';
        setLoading(false);
        unreachable.add(folderKey(folder));
        renderRecentFolders();

        const message = errorText(err);
        showErrorAlert(`Could not open this folder.\n\n${message}`);
        if (!currentView) {
            showEditorMessage({
                icon: 'unplug',
                title: "Can't open this folder",
                body: message,
                button: { label: 'Try again', onClick: () => void openFolder(folder, true) },
            });
        }
        return 'failed';
    }
    if (token !== loadToken) return 'cancelled';

    setLoading(false);
    unreachable.delete(folderKey(folder));
    showFolder(folder, state);
    return 'opened';
}

function showFolder(folder: string, state: FolderView) {
    const rootChanged = !contentFolder || !isInside(folder, contentFolder);
    if (rootChanged) {
        // A playlist opens with the folder holding its base preset, so the days of an event are
        // beside the day that was opened
        const root = chooseContentFolder(folder, state);
        setContentFolder(root, state.hasConfig && folderKey(root) === folderKey(folder));
        saveRecentFolders(addRecent(recentFolders, root, state.baseFile, RECENT_FOLDERS_LIMIT));
    }
    saveRecentFolders(setRecentLast(recentFolders, contentFolder, folder));

    currentFolder = folder;
    currentView = state;
    renderConfigPage(state, relativeTitle(contentFolder, folder));
    updateActionButtons();

    tree.markPlaylist(folder, state.hasConfig);
    tree.select(folder);
    updateDirtyDot();
    if (rootChanged) void showInTree(folder, contentFolder);
    else void tree.reveal(folder).then(() => tree.select(folder));
}

// Reloads the open folder from disk, after an edit or a refresh
async function reloadCurrentFolder() {
    if (!currentFolder) return;
    const state = await window.api.getFolderState(currentFolder);
    currentView = state;
    renderConfigPage(state, relativeTitle(contentFolder, currentFolder));
    tree.markPlaylist(currentFolder, state.hasConfig);
    updateDirtyDot();
}

function showNoFolder() {
    currentFolder = '';
    currentView = null;
    clearConfigPage();
    updateActionButtons();
    showEditorMessage({
        icon: 'folder-open',
        title: 'Choose a content folder',
        body: 'Pick the folder of an event or of a single playlist. The folders in it appear on the left, and the folders you open are kept under Recent folders.',
        button: { label: 'Browse…', onClick: () => void browseForFolder() },
    });
}

// ===== Browse =====
async function browseForFolder() {
    selectPlayFolderBtn.disabled = true;

    try {
        const folder = await window.api.selectPlayFolder(contentFolder || currentFolder);
        if (folder) await openFolder(folder);
    } catch (err) {
        showErrorAlert(err);
    } finally {
        selectPlayFolderBtn.disabled = false;
    }
}
selectPlayFolderBtn.addEventListener('click', () => void browseForFolder());

window.api.onOpenFolder((folder) => void openFolder(folder));

// ===== Page Zooming like in Chrome =====
const container = document.getElementById('zoom-ui') as HTMLDivElement;
const zoomLabel = document.getElementById('zoom-level') as HTMLSpanElement;
const btnIn = document.getElementById('zoom-in') as HTMLButtonElement;
const btnOut = document.getElementById('zoom-out') as HTMLButtonElement;

let hideTimer: number | null = null;

function show() {
    container.classList.remove('hidden');

    requestAnimationFrame(() => {
        container.classList.remove('opacity-0', 'scale-90');
        container.classList.add('opacity-100', 'scale-100');
    });

    if (hideTimer) clearTimeout(hideTimer);

    hideTimer = window.setTimeout(() => {
        container.classList.add('opacity-0');

        setTimeout(() => {
            container.classList.add('hidden');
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
window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;

    // Normalize keys
    const key = e.key;

    if (key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarCollapsed(!appElement.classList.contains('sidebar-collapsed'));
    }

    if (key === '=' || key === '+') {
        e.preventDefault();
        window.api.zoomIn();
    }

    if (key === '-') {
        e.preventDefault();
        window.api.zoomOut();
    }

    if (e.code === 'Digit0' || e.code === 'Numpad0') {
        e.preventDefault();
        window.api.zoomReset();
    }
});

// ===== Creating the preset =====

// Generates the preset(s) for the folder with the preset settings and shows the report. Errors
// are shown here too.
async function generatePreset(folderPath: string) {
    const enableBus = enableBusInput.value;
    const collapse = collapseInputsInput.value === '1';
    const customParentFolder = customParentFolderInput.value.trim();
    try {
        const reports = await window.api.createPreset(
            folderPath,
            enableBus,
            collapse,
            customParentFolder,
        );

        const alertsList = document.getElementById('home-alerts-list')!;
        alertsList.innerHTML = ''; // Clear previous alerts

        const playlists = reports.filter((report) => report.playlist);
        if (playlists.length === 0) {
            showErrorAlert(
                'No playlist found in this folder. Open a folder of numbered media and create its preset, or one that has a `folder-player.vfp` config file.',
            );
            return;
        }

        const folderText = playlists.length === 1 ? 'folder' : 'folders';
        document.getElementById('preset-creation-summary')!.textContent =
            `Created presets for ${playlists.length} ${folderText}`;

        const allAlerts = reports.flatMap((r) => r.alerts);
        const totalErrors = allAlerts.filter((a) => a.type === 'error').length;
        const totalWarnings = allAlerts.filter((a) => a.type === 'warning').length;
        const summaryContainer = document.getElementById('preset-report-summary')!;

        if (totalErrors === 0 && totalWarnings === 0) {
            summaryContainer.innerHTML = '<span class="chip chip-success">No issues</span>';
        } else {
            summaryContainer.innerHTML = getReportSummaryHtml(totalErrors, totalWarnings);
        }

        reports.forEach((report) => {
            const folderReportDiv = document.createElement('div');
            folderReportDiv.className = 'rounded-xl border border-line bg-surface-2 p-4';

            let html = `
                <div class="flex items-start justify-between gap-4">
                    <div class="min-w-0">
                      <h3 class="flex items-center gap-2 font-semibold"><i data-lucide="folder" class="h-4 w-4 shrink-0 text-ink-faint"></i><span class="truncate" title="${escapeHtml(report.folder)}">${escapeHtml(report.folder)}</span></h3>
                      ${report.playlist ? `<p class="mt-0.5 truncate pl-6 text-xs text-ink-subtle" title="${escapeHtml(report.baseFile ?? 'Base preset not found')}">Base: ${escapeHtml(report.baseFile ?? 'Not found')}</p>` : ''}
                    </div>
                    ${report.alerts && report.alerts.length > 0 ? '' : '<span class="chip chip-success shrink-0">No issues</span>'}
                </div>
            `;
            if (report.alerts && report.alerts.length > 0) {
                html += `<ul class="mt-3 space-y-2.5 border-t border-line pt-3">${report.alerts.map(getAlertItemHtml).join('')}</ul>`;
            }

            folderReportDiv.innerHTML = html;
            alertsList.appendChild(folderReportDiv);
        });

        (window as any).lucide?.createIcons();

        (document.getElementById('create-preset-alerts') as any).showModal();
    } catch (err) {
        showErrorAlert(err);
    }
}

// ===== Editor buttons =====
const discardChangesDialog = document.getElementById('discard-changes-dialog') as HTMLDialogElement;

// True when nothing is unsaved or the user chooses to discard it; Escape keeps editing
function confirmDiscardChanges(): Promise<boolean> {
    if (!hasUnsavedChanges()) return Promise.resolve(true);

    return new Promise((resolve) => {
        discardChangesDialog.returnValue = '';
        discardChangesDialog.addEventListener(
            'close',
            () => resolve(discardChangesDialog.returnValue === 'discard'),
            { once: true },
        );
        discardChangesDialog.showModal();
    });
}

refreshConfigBtn.addEventListener('click', async () => {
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
});

// Saves the edited config and reloads the page from the file. False when the save failed.
async function saveConfig(folderPath: string) {
    saveConfigBtn.disabled = true;
    try {
        const config = getEditedConfig();
        await window.api.saveFolderConfig({ folderPath, config });
        showSuccessAlert('Config Saved');
        // Reload so the saved options, alerts and Save button state all reflect the file
        await reloadCurrentFolder();
        return true;
    } catch (err) {
        showErrorAlert(err);
        saveConfigBtn.disabled = false;
        return false;
    }
}

saveConfigBtn.addEventListener('click', async () => {
    if (!currentFolder) return;
    await saveConfig(currentFolder);
});

// Saves unsaved edits first, so the preset is built from what the page shows. A folder with no
// edits is not saved: building a container must not write a config file into it.
generatePresetBtn.addEventListener('click', async () => {
    if (!currentFolder) return;
    const folderPath = currentFolder;

    generatePresetBtn.disabled = true;
    try {
        if (hasUnsavedChanges() && !(await saveConfig(folderPath))) return;
        await generatePreset(folderPath);
        // Creating the preset of a new folder gave it a config file, so it is a playlist now
        if (folderKey(currentFolder) === folderKey(folderPath) && !currentView?.hasConfig) {
            await reloadCurrentFolder().catch(() => {});
        }
    } finally {
        generatePresetBtn.disabled = !currentFolder;
    }
});

// ===== Start =====
function init() {
    enableBusInput.value = readStorage(STORAGE_KEYS.ENABLE_BUS) ?? 'A';
    collapseInputsInput.value = readStorage(STORAGE_KEYS.COLLAPSE_INPUTS) ?? '0';
    customParentFolderInput.value = readStorage(STORAGE_KEYS.CUSTOM_PARENT_FOLDER) ?? '';

    const savedWidth = Number(readStorage(STORAGE_KEYS.SIDEBAR_WIDTH));
    if (savedWidth > 0) setSidebarWidth(savedWidth);
    setSidebarCollapsed(readStorage(STORAGE_KEYS.SIDEBAR_COLLAPSED) === '1');
    setRecentCollapsed(readStorage(STORAGE_KEYS.RECENT_COLLAPSED) === '1');

    const saved = readStorage(STORAGE_KEYS.PLAY_FOLDER) ?? recentFolders[0]?.folder ?? '';
    renderRecentFolders();
    void checkRecentReachability();

    if (saved) setContentFolder(saved);
    else showNoFolder();

    // The app may have been started by opening a folder-player.vfp file; otherwise open the
    // content folder it was left on
    window.api.getLaunchFolder().then((launched) => {
        const folder = launched ?? saved;
        if (folder) void openFolder(folder);
    });
}

hideEditorMessage();
init();
