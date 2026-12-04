import fs from 'fs';
import path from 'path';

import { FILE_TYPES, compareFiles, getLeadingKeys } from './file-manager.js';
import type { Alert } from './types.js';

// The config file (folder-player.vfp): JSON holding the item options for each key.
// This module is the only place that knows the file format. A legacy folder-player.txt
// (one line per key, e.g. `3 AudioFile Image cam 150%`) is still read, and replaced by a
// .vfp file the next time the config is saved.

export const CONFIG_FILE_NAME = 'folder-player.vfp';
export const LEGACY_CONFIG_FILE_NAME = 'folder-player.txt';
const FORMAT_VERSION = 1;

export type ItemOptions = {
    types: string[];
    cam: boolean;
    mic: boolean;
    loop: boolean;
    volume: number; // percent
    seconds: number; // per slide
};

export type FolderConfig = Map<string, ItemOptions>;

const VOLUME = { default: 100, min: 0, max: 1000 };
const SECONDS = { default: 10, min: 1, max: 1000 };

// Audio and video come first: the visual on the same key is their overlay
const TYPE_ORDER = [
    FILE_TYPES.AUDIO,
    FILE_TYPES.VIDEO,
    FILE_TYPES.IMAGE,
    FILE_TYPES.FOLDER,
    FILE_TYPES.POWERPOINT,
];

const FLAGS = ['cam', 'mic', 'loop'] as const;
// The fields of an item in the file that this version knows; any other field is kept as is
const KNOWN_ITEM_FIELDS = ['key', 'types', ...FLAGS, 'volume', 'seconds'];

type Json = Record<string, unknown>;

export function defaultItemOptions(): ItemOptions {
    return {
        types: [],
        cam: false,
        mic: false,
        loop: false,
        volume: VOLUME.default,
        seconds: SECONDS.default,
    };
}

export function getItemOptions(config: FolderConfig | null, key: string): ItemOptions {
    return config?.get(key) ?? defaultItemOptions();
}

export function hasConfigFile(folderPath: string) {
    return (
        fs.existsSync(path.join(folderPath, CONFIG_FILE_NAME)) ||
        fs.existsSync(path.join(folderPath, LEGACY_CONFIG_FILE_NAME))
    );
}

function inRange(value: unknown, range: { min: number; max: number }): value is number {
    return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= range.min &&
        value <= range.max
    );
}

function isJsonObject(value: unknown): value is Json {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// ===== Reading =====

export type ReadConfig = {
    config: FolderConfig;
    alerts: Alert[];
    preset: string | null; // file name of the last preset generated in the folder
};

// null when the folder has no config file
export function readConfig(folderPath: string): ReadConfig | null {
    let text: string;
    try {
        text = fs.readFileSync(path.join(folderPath, CONFIG_FILE_NAME), 'utf-8');
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
            return unreadable(err);
        }
        return readLegacyConfig(folderPath);
    }
    return parseConfigFile(text);
}

// A file that can't be read still counts as a config file, so its folder opens and the page can
// show why; saving replaces it
function unreadable(err: unknown): ReadConfig {
    const reason = err instanceof Error ? err.message : String(err);
    const alert: Alert = {
        key: '',
        type: 'error',
        msg: `The config file can't be read: ${reason}`,
    };
    return { config: new Map(), alerts: [alert], preset: null };
}

export function parseConfig(text: string) {
    const { config, alerts } = parseConfigFile(text);
    return { config, alerts };
}

function parseConfigFile(text: string): ReadConfig {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch (err) {
        return unreadable(err);
    }
    if (!isJsonObject(data)) return unreadable(new Error('it is not a JSON object.'));

    const config: FolderConfig = new Map();
    const alerts: Alert[] = [];
    const warn = (key: string, msg: string) => alerts.push({ key, type: 'warning', msg });

    if (typeof data.version === 'number' && data.version > FORMAT_VERSION) {
        warn(
            '',
            `The config file comes from a newer version of vMix Folder Player. Options this version doesn't know are kept when you save.`,
        );
    }

    if (data.items !== undefined && !Array.isArray(data.items)) {
        warn('', `The config file's "items" must be a list, ignoring it.`);
    }
    const rawItems = Array.isArray(data.items) ? data.items : [];

    for (const rawItem of rawItems) {
        const key = normaliseKey(rawItem);
        if (key === null) {
            warn('', `Ignoring a config item without a valid key: ${JSON.stringify(rawItem)}`);
            continue;
        }
        if (config.has(key)) warn(key, `The config file has more than one item for key ${key}.`);
        config.set(key, parseItem(rawItem as Json, key, warn));
    }

    const preset = typeof data.preset === 'string' && data.preset !== '' ? data.preset : null;
    return { config, alerts, preset };
}

// '03' → '3'; null when the item has no key made of a number and an optional _number
function normaliseKey(rawItem: unknown) {
    if (!isJsonObject(rawItem) || typeof rawItem.key !== 'string') return null;
    if (!/^\d+(_\d+)?$/.test(rawItem.key)) return null;
    return getLeadingKeys(rawItem.key)[0];
}

function parseItem(raw: Json, key: string, warn: (key: string, msg: string) => void) {
    const item = defaultItemOptions();

    if (raw.types !== undefined) {
        if (Array.isArray(raw.types) && raw.types.every((type) => TYPE_ORDER.includes(type))) {
            item.types = TYPE_ORDER.filter((type) => (raw.types as unknown[]).includes(type));
        } else {
            warn(
                key,
                `"types" must be a list of file types (${TYPE_ORDER.join(', ')}), ignoring it.`,
            );
        }
    }

    for (const flag of FLAGS) {
        if (raw[flag] === undefined) continue;
        if (typeof raw[flag] === 'boolean') item[flag] = raw[flag];
        else warn(key, `"${flag}" must be true or false, using false.`);
    }

    readNumber(raw, 'volume', VOLUME, '%', 'Volume', key, warn, (value) => (item.volume = value));
    readNumber(
        raw,
        'seconds',
        SECONDS,
        's',
        'Seconds',
        key,
        warn,
        (value) => (item.seconds = value),
    );

    return item;
}

function readNumber(
    raw: Json,
    field: string,
    range: { default: number; min: number; max: number },
    unit: string,
    label: string,
    key: string,
    warn: (key: string, msg: string) => void,
    set: (value: number) => void,
) {
    const value = raw[field];
    if (value === undefined) return;
    if (inRange(value, range)) {
        set(value);
        return;
    }
    warn(
        key,
        `${label} ${JSON.stringify(value)} is out of range (${range.min}–${range.max}${unit}), using ${range.default}${unit}.`,
    );
}

function readLegacyConfig(folderPath: string): ReadConfig | null {
    let text: string;
    try {
        text = fs.readFileSync(path.join(folderPath, LEGACY_CONFIG_FILE_NAME), 'utf-8');
    } catch {
        return null;
    }
    return { ...parseLegacyConfig(text), preset: null };
}

// The text format of folder-player.txt. Words it doesn't recognise are dropped: no newer text
// format exists, so they can only be hand-typed text.
export function parseLegacyConfig(text: string): { config: FolderConfig; alerts: Alert[] } {
    const config: FolderConfig = new Map();
    const alerts: Alert[] = [];

    for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const words = trimmed.split(/\s+/).slice(1);

        for (const key of getLeadingKeys(trimmed)) {
            if (key === '') continue;
            if (!config.has(key)) config.set(key, defaultItemOptions());
            const item = config.get(key)!;
            for (const word of words) applyLegacyWord(item, key, word, alerts);
        }
    }

    return { config, alerts };
}

function applyLegacyWord(item: ItemOptions, key: string, word: string, alerts: Alert[]) {
    if (TYPE_ORDER.includes(word)) {
        if (!item.types.includes(word)) item.types.push(word);
        return;
    }
    if (word === 'cam' || word === 'mic' || word === 'loop') {
        item[word] = true;
        return;
    }

    const volume = word.match(/^(\d+)%$/);
    if (volume) {
        const value = Number(volume[1]);
        if (inRange(value, VOLUME)) item.volume = value;
        else alertOutOfRange(key, word, alerts, 'Volume', VOLUME, '%');
        return;
    }

    const seconds = word.match(/^(\d+)s$/);
    if (seconds) {
        const value = Number(seconds[1]);
        if (inRange(value, SECONDS)) item.seconds = value;
        else alertOutOfRange(key, word, alerts, 'Seconds', SECONDS, 's');
    }
}

function alertOutOfRange(
    key: string,
    word: string,
    alerts: Alert[],
    label: string,
    range: { default: number; min: number; max: number },
    unit: string,
) {
    alerts.push({
        key,
        type: 'warning',
        msg: `${label} ${word} is out of range (${range.min}–${range.max}${unit}), using ${range.default}${unit}.`,
    });
}

// The options of a key as words, for messages: `AudioFile Image cam 150%`
export function formatItemOptions(item: ItemOptions) {
    const words = [...TYPE_ORDER.filter((type) => item.types.includes(type))];
    for (const flag of FLAGS) if (item[flag]) words.push(flag);
    if (item.volume !== VOLUME.default) words.push(`${item.volume}%`);
    if (item.seconds !== SECONDS.default) words.push(`${item.seconds}s`);
    return words.join(' ');
}

// ===== Writing =====

// Throws when an option is out of range, so a bad value never reaches the file
function validateItem(key: string, item: ItemOptions) {
    if (!inRange(item.volume, VOLUME)) {
        throw new Error(
            `Volume for ${key} must be a whole number between ${VOLUME.min} and ${VOLUME.max} %.`,
        );
    }
    if (!inRange(item.seconds, SECONDS)) {
        throw new Error(
            `Seconds per slide for ${key} must be a whole number between ${SECONDS.min} and ${SECONDS.max}.`,
        );
    }
}

function hasOptions(item: ItemOptions) {
    return (
        item.cam ||
        item.mic ||
        item.loop ||
        item.volume !== VOLUME.default ||
        item.seconds !== SECONDS.default
    );
}

// The .vfp file as it is on disk, if it parses, so a save keeps what this version doesn't know
function readRawConfig(folderPath: string): Json | null {
    try {
        const data = JSON.parse(fs.readFileSync(path.join(folderPath, CONFIG_FILE_NAME), 'utf-8'));
        return isJsonObject(data) ? data : null;
    } catch {
        return null;
    }
}

// An item for the file: the raw item with this version's fields updated and the unknown ones
// kept, or null when nothing in it needs keeping. Types alone don't make an item: they only
// record what the options were set for.
function buildItem(key: string, options: ItemOptions, rawItem: Json | undefined): Json | null {
    const unknown = Object.entries(rawItem ?? {}).filter(
        ([name]) => !KNOWN_ITEM_FIELDS.includes(name),
    );
    if (!hasOptions(options) && unknown.length === 0) return null;

    const item: Json = { key };
    const types = TYPE_ORDER.filter((type) => options.types.includes(type));
    if (types.length > 0) item.types = types;
    for (const flag of FLAGS) if (options[flag]) item[flag] = true;
    if (options.volume !== VOLUME.default) item.volume = options.volume;
    if (options.seconds !== SECONDS.default) item.seconds = options.seconds;
    return Object.assign(item, Object.fromEntries(unknown));
}

// Writes through a temp file and renames it over the target. On Windows the rename fails with
// EPERM/EBUSY/EACCES while another program (a sync client, antivirus, the Explorer preview pane)
// has the target open, so it is retried briefly, and if it still fails the content is written
// straight into the file instead, which those programs usually allow.
function writeFileAtomically(filePath: string, content: string) {
    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, content, 'utf-8');
    try {
        for (let attempt = 0; ; attempt++) {
            try {
                fs.renameSync(tempPath, filePath);
                return;
            } catch (error) {
                const code = (error as NodeJS.ErrnoException).code;
                if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') throw error;
                if (attempt >= 4) break;
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (attempt + 1));
            }
        }
        fs.writeFileSync(filePath, content, 'utf-8');
    } finally {
        fs.rmSync(tempPath, { force: true });
    }
}

// Applies `update` to the raw JSON on disk (or a new file) and writes it back atomically.
// The legacy folder-player.txt goes only after the new file is in place.
function saveRawConfig(folderPath: string, update: (raw: Json) => void) {
    if (!fs.existsSync(folderPath)) {
        throw new Error('Folder does not exist');
    }

    const raw = readRawConfig(folderPath) ?? {};
    update(raw);

    // version, preset and items first, so the file reads well; other fields follow
    const { version, preset, items, ...rest } = raw;
    const data: Json = {
        version: typeof version === 'number' && version > FORMAT_VERSION ? version : FORMAT_VERSION,
    };
    if (preset !== undefined) data.preset = preset;
    data.items = Array.isArray(items) ? items : [];
    Object.assign(data, rest);

    const filePath = path.join(folderPath, CONFIG_FILE_NAME);
    writeFileAtomically(filePath, JSON.stringify(data, null, 4) + '\n');

    try {
        fs.rmSync(path.join(folderPath, LEGACY_CONFIG_FILE_NAME), { force: true });
    } catch {
        // The .vfp file wins over a leftover .txt, so this isn't worth failing the save for
    }
}

// The items for the file: `config` merged into the raw items on disk
function mergeItems(config: FolderConfig, rawItems: unknown): unknown[] {
    const keys = Array.from(config.keys()).sort(compareFiles);
    const rawByKey = new Map<string, Json>();
    const unkeyed: unknown[] = []; // items this version can't place: kept as they are
    for (const rawItem of Array.isArray(rawItems) ? rawItems : []) {
        const key = normaliseKey(rawItem);
        if (key === null) unkeyed.push(rawItem);
        else if (!rawByKey.has(key)) rawByKey.set(key, rawItem as Json);
    }

    const items: unknown[] = [];
    for (const key of keys) {
        const options = { ...defaultItemOptions(), ...config.get(key)! };
        const item = buildItem(key, options, rawByKey.get(key));
        if (item) items.push(item);
    }
    return [...items, ...unkeyed];
}

export function writeConfig(folderPath: string, config: FolderConfig) {
    for (const [key, options] of config) validateItem(key, { ...defaultItemOptions(), ...options });

    saveRawConfig(folderPath, (raw) => {
        raw.items = mergeItems(config, raw.items);
    });
}

// The same check without blocking the main process, for walks over many folders
export async function hasConfigFileAsync(folderPath: string) {
    const exists = (name: string) =>
        fs.promises.access(path.join(folderPath, name)).then(
            () => true,
            () => false,
        );
    return (await exists(CONFIG_FILE_NAME)) || (await exists(LEGACY_CONFIG_FILE_NAME));
}

// Records the file name of the preset just generated in the folder. Creates the config file when
// the folder has none, and moves the items of a legacy folder-player.txt into it. Does nothing
// when the .vfp file is there but can't be read: saving would replace the options in it, and the
// page already reports the problem.
export function writePresetName(folderPath: string, fileName: string) {
    const filePath = path.join(folderPath, CONFIG_FILE_NAME);
    if (fs.existsSync(filePath) && readRawConfig(folderPath) === null) return;

    const legacy = fs.existsSync(filePath) ? null : readLegacyConfig(folderPath);
    saveRawConfig(folderPath, (raw) => {
        raw.preset = fileName;
        if (legacy) raw.items = mergeItems(legacy.config, raw.items);
    });
}
