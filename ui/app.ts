import './theme.js';
import { getEditedConfig, hasUnsavedChanges, renderConfigPage } from './config.js';
import {
    showErrorAlert,
    showSuccessAlert,
    escapeHtml,
    getAlertItemHtml,
    getReportSummaryHtml,
} from './utils.js';
import type { Alert } from './types.js';
import {
    addRecentFolder as addRecent,
    folderKey,
    groupRecentFolders,
    parseRecentFolders,
    removeRecentFolder as removeRecent,
    setRecentBase,
    type RecentFolder,
} from './recent-folders.js';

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
const playFolderInput = document.getElementById('play-folder-input') as HTMLTextAreaElement;
const customParentFolderInput = document.getElementById(
    'custom-parent-folder-input',
) as HTMLInputElement;

const enableBusInput = document.getElementById('enable-bus-input') as HTMLInputElement;
const collapseInputsInput = document.getElementById('collapse-inputs-input') as HTMLInputElement;
const editConfigBtn = document.getElementById('edit-config-btn') as HTMLButtonElement;
const createPresetBtn = document.getElementById('create-preset-btn') as HTMLButtonElement;
const selectPlayFolderBtn = document.getElementById('select-play-folder-btn') as HTMLButtonElement;

// ===== Navigation =====

const homePage = document.getElementById('home-page')!;
const configPage = document.getElementById('config-page')!;

function goToHomePage() {
    configPage.classList.add('hidden');
    homePage.classList.remove('hidden');
    requestAnimationFrame(resizePathInputs);
}

function goToConfigPage() {
    homePage.classList.add('hidden');
    configPage.classList.remove('hidden');
}

// ===== Local Storage =====
const STORAGE_KEYS = {
    ENABLE_BUS: 'enableBus',
    COLLAPSE_INPUTS: 'collapseInputs',
    PLAY_FOLDER: 'playFolder',
    CUSTOM_PARENT_FOLDER: 'customParentFolder',
    RECENT_FOLDERS: 'recentFolders',
};

function getRecentFolders(): RecentFolder[] {
    return parseRecentFolders(localStorage.getItem(STORAGE_KEYS.RECENT_FOLDERS));
}

function saveRecentFolders(folders: RecentFolder[]) {
    localStorage.setItem(STORAGE_KEYS.RECENT_FOLDERS, JSON.stringify(folders));
    renderRecentFolders();
}

// base is the folder's base preset when the caller already knows it; otherwise it is looked up
function addRecentFolder(folder: string, base?: string | null) {
    saveRecentFolders(addRecent(getRecentFolders(), folder, base, RECENT_FOLDERS_LIMIT));
    if (base === undefined) void lookUpRecentBase(folder);
}

// Remembers where the folder's base preset is, so folders sharing one are listed together
async function lookUpRecentBase(folder: string) {
    try {
        const state = await window.api.getFolderState(folder);
        saveRecentFolders(setRecentBase(getRecentFolders(), folder, state.baseFile));
    } catch {
        // The folder is gone or unreadable; try again the next time it is added or the app starts
    }
}

// Folders saved by an older version, or whose lookup failed, have no base yet
function lookUpMissingRecentBases() {
    for (const { folder, base } of getRecentFolders()) {
        if (base === undefined) void lookUpRecentBase(folder);
    }
}

function setPlayFolder(folder: string) {
    playFolderInput.value = folder;
    localStorage.setItem(STORAGE_KEYS.PLAY_FOLDER, folder);
    resizeTextArea(playFolderInput);
    renderRecentFolders();
}

function resizeTextArea(textArea: HTMLTextAreaElement) {
    if (textArea.offsetParent === null) return;

    textArea.style.height = 'auto';
    textArea.style.height = `${textArea.scrollHeight}px`;
}

function resizePathInputs() {
    resizeTextArea(playFolderInput);
}

playFolderInput.addEventListener('input', () => {
    localStorage.setItem(STORAGE_KEYS.PLAY_FOLDER, playFolderInput.value);
    resizeTextArea(playFolderInput);
});
window.addEventListener('resize', resizePathInputs);
enableBusInput.addEventListener('input', () => {
    localStorage.setItem(STORAGE_KEYS.ENABLE_BUS, enableBusInput.value);
});
collapseInputsInput.addEventListener('input', () => {
    localStorage.setItem(STORAGE_KEYS.COLLAPSE_INPUTS, collapseInputsInput.value);
});
customParentFolderInput.addEventListener('input', () => {
    localStorage.setItem(STORAGE_KEYS.CUSTOM_PARENT_FOLDER, customParentFolderInput.value);
});

function init() {
    enableBusInput.value = localStorage.getItem(STORAGE_KEYS.ENABLE_BUS) ?? 'A';
    collapseInputsInput.value = localStorage.getItem(STORAGE_KEYS.COLLAPSE_INPUTS) ?? '0';
    customParentFolderInput.value = localStorage.getItem(STORAGE_KEYS.CUSTOM_PARENT_FOLDER) ?? '';

    setPlayFolder(
        localStorage.getItem(STORAGE_KEYS.PLAY_FOLDER) ?? getRecentFolders()[0]?.folder ?? '',
    );
    renderRecentFolders();
    lookUpMissingRecentBases();

    // The app was started by opening a folder-player.vfp file
    window.api.getLaunchFolder().then((folder) => {
        if (folder) openConfigForFolder(folder);
    });
}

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

// ===== Home Page =====
function renderRecentFolders() {
    const folders = getRecentFolders();
    const current = playFolderInput.value.trim();

    const list = document.getElementById('recent-folders-table')!;
    list.innerHTML = '';
    document.getElementById('recent-folders-count')!.textContent = folders.length
        ? String(folders.length)
        : '';

    if (folders.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'px-3 py-6 text-center text-[13px] text-ink-faint';
        empty.textContent = 'Folders you open will show up here.';
        list.appendChild(empty);
        return;
    }

    // Folders sharing a base preset are listed together under where that base is
    const groups = groupRecentFolders(folders);
    const hasBases = groups.some((group) => group.base);
    groups.forEach((group) => {
        if (hasBases) {
            const header = document.createElement('li');
            header.className = 'mt-2 flex items-center gap-2 px-3 pt-1 pb-0.5 first:mt-0';
            header.title = group.base ?? 'No base preset found';
            header.innerHTML = `
                <i data-lucide="file-cog" class="h-3.5 w-3.5 shrink-0 text-ink-faint"></i>
                <span class="min-w-0 flex-1 truncate text-xs font-medium text-ink-subtle"></span>`;
            header.querySelector('span')!.textContent =
                group.location ?? group.base ?? 'No base preset';
            list.appendChild(header);
        }

        group.folders.forEach(({ folder, label, depth }) => {
            const isCurrent = folderKey(folder) === folderKey(current);
            const li = document.createElement('li');
            li.className = `group flex cursor-pointer items-center gap-3 rounded-lg py-1.5 pr-3 transition-colors hover:bg-surface-3 ${isCurrent ? 'bg-surface-2' : ''}`;
            li.title = folder;
            // Folders inside another folder of the list are indented below it
            li.style.paddingLeft = `${(hasBases ? 36 : 12) + depth * 20}px`;
            li.innerHTML = `
                <i data-lucide="${isCurrent ? 'folder-open' : 'folder'}" class="h-4 w-4 shrink-0 ${isCurrent ? 'text-accent-ink' : 'text-ink-faint'}"></i>
                <span class="min-w-0 flex-1 truncate text-[13px] ${isCurrent ? 'text-ink' : 'text-ink-muted'}"></span>`;
            li.querySelector('span')!.textContent = label;

            // Click to reuse folder
            li.addEventListener('click', () => setPlayFolder(folder));

            const deleteBtn = document.createElement('button');
            deleteBtn.className =
                'btn btn-sm btn-ghost btn-icon opacity-0 group-hover:opacity-100 hover:text-danger';
            deleteBtn.title = 'Remove from recent';
            deleteBtn.setAttribute('aria-label', 'Remove from recent');
            deleteBtn.innerHTML = '<i data-lucide="x"></i>';
            deleteBtn.addEventListener('click', (event) => {
                event.stopPropagation(); // Prevent triggering the folder click event
                removeRecentFolder(folder);
            });
            li.appendChild(deleteBtn);

            list.appendChild(li);
        });
    });

    (window as any).lucide?.createIcons();
}

function removeRecentFolder(folderPath: string) {
    saveRecentFolders(removeRecent(getRecentFolders(), folderPath));
}

editConfigBtn.addEventListener('click', () => {
    const folderPath = playFolderInput.value;

    if (!folderPath) {
        alert('Please select the content folder.');
        return;
    }

    openConfigForFolder(folderPath);
});

// Shows the config page for a folder: from the Edit button, or from opening its config file
async function openConfigForFolder(folderPath: string) {
    // The config page keeps its edits while it is hidden, so only ask when it is showing
    const isConfigPageShowing = !configPage.classList.contains('hidden');
    if (isConfigPageShowing && !(await confirmDiscardChanges())) return;

    editConfigBtn.disabled = true;
    try {
        const state = await window.api.getFolderState(folderPath);
        setPlayFolder(folderPath);
        configFolderStack = [folderPath];
        updateConfigBackButton();
        renderConfigPage(state);
        addRecentFolder(folderPath, state.baseFile);
        goToConfigPage();
    } catch (err) {
        const message =
            err instanceof Error
                ? err.message.replace(
                      /^Error invoking remote method 'get-folder-state': Error: /,
                      '',
                  )
                : String(err);
        showErrorAlert(`Could not open config for this folder.\n\n${message}`);
    } finally {
        editConfigBtn.disabled = false;
    }
}

window.api.onOpenFolder(openConfigForFolder);

selectPlayFolderBtn.addEventListener('click', async () => {
    selectPlayFolderBtn.disabled = true;

    try {
        const folder = await window.api.selectPlayFolder(playFolderInput.value.trim());

        if (folder) {
            setPlayFolder(folder);
            addRecentFolder(folder);
        }
    } catch (err) {
        showErrorAlert(err);
    } finally {
        selectPlayFolderBtn.disabled = false;
    }
});

document
    .getElementById('clear-play-folder-btn')!
    .addEventListener('click', () => setPlayFolder(''));

// Generates the preset(s) for the folder with the preset settings from the home page and shows
// the report. Errors are shown here too.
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

        if (!reports || reports.length === 0) {
            showErrorAlert(
                'No media files or `folder-player.vfp` config file found in this folder.',
            );
            return;
        }

        const folderText = reports.length === 1 ? 'folder' : 'folders';
        document.getElementById('preset-creation-summary')!.textContent =
            `Created presets for ${reports.length} ${folderText}`;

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
                      <p class="mt-0.5 truncate pl-6 text-xs text-ink-subtle" title="${escapeHtml(report.baseFile ?? 'Base preset not found')}">Base: ${escapeHtml(report.baseFile ?? 'Not found')}</p>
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

createPresetBtn.addEventListener('click', async () => {
    const folderPath = playFolderInput.value;

    if (!folderPath) {
        alert('Please select the content folder.');
        return;
    }

    addRecentFolder(folderPath);
    createPresetBtn.disabled = true;
    try {
        await generatePreset(folderPath);
    } finally {
        createPresetBtn.disabled = false;
    }
});

// ===== Config Page =====

// Folders opened on the config page; the last one is shown. Subfolder playlists push onto it.
let configFolderStack: string[] = [];
const cancelConfigBtn = document.getElementById('cancel-config-btn') as HTMLButtonElement;

function getConfigFolder() {
    return configFolderStack[configFolderStack.length - 1] ?? playFolderInput.value;
}

function updateConfigBackButton() {
    const label = configFolderStack.length > 1 ? 'Back to parent folder' : 'Back';
    cancelConfigBtn.title = label;
    cancelConfigBtn.setAttribute('aria-label', label);
}

async function showConfigFolder(folderPath: string) {
    const state = await window.api.getFolderState(folderPath);
    renderConfigPage(state);
    updateConfigBackButton();
}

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

cancelConfigBtn.addEventListener('click', async () => {
    if (!(await confirmDiscardChanges())) return;

    if (configFolderStack.length <= 1) {
        configFolderStack = [];
        goToHomePage();
        return;
    }
    configFolderStack.pop();
    try {
        await showConfigFolder(getConfigFolder());
    } catch (err) {
        showErrorAlert(err);
    }
});

document.addEventListener('open-config-folder', async (event) => {
    const folderPath = (event as CustomEvent<string>).detail;
    if (!(await confirmDiscardChanges())) return;

    configFolderStack.push(folderPath);
    try {
        await showConfigFolder(folderPath);
        document.querySelector('#config-page .overflow-y-auto')?.scrollTo(0, 0);
    } catch (err) {
        configFolderStack.pop();
        showErrorAlert(err);
    }
});

const saveConfigBtn = document.getElementById('save-config-btn') as HTMLButtonElement;
const refreshConfigBtn = document.getElementById('refresh-config-btn') as HTMLButtonElement;
const generatePresetBtn = document.getElementById('generate-preset-btn') as HTMLButtonElement;
refreshConfigBtn.addEventListener('click', async () => {
    const folderPath = getConfigFolder();

    if (!folderPath) {
        showErrorAlert('Content folder is not found.');
        return;
    }
    if (!(await confirmDiscardChanges())) return;

    refreshConfigBtn.disabled = true;
    try {
        const state = await window.api.getFolderState(folderPath);
        renderConfigPage(state);
    } catch (err) {
        showErrorAlert(err);
    } finally {
        refreshConfigBtn.disabled = false;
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
        renderConfigPage(await window.api.getFolderState(folderPath));
        return true;
    } catch (err) {
        showErrorAlert(err);
        saveConfigBtn.disabled = false;
        return false;
    }
}

saveConfigBtn.addEventListener('click', async () => {
    const folderPath = getConfigFolder();

    if (!folderPath) {
        showErrorAlert('Content folder is not found.');
        return;
    }
    await saveConfig(folderPath);
});

// Saves unsaved edits first, so the preset is built from what the page shows
generatePresetBtn.addEventListener('click', async () => {
    const folderPath = getConfigFolder();

    if (!folderPath) {
        showErrorAlert('Content folder is not found.');
        return;
    }
    generatePresetBtn.disabled = true;
    try {
        if (!saveConfigBtn.disabled && !(await saveConfig(folderPath))) return;
        await generatePreset(folderPath);
    } finally {
        generatePresetBtn.disabled = false;
    }
});

init();
