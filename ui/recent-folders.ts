// The recent folders list: what is remembered and how it is grouped. Pure functions with no DOM,
// so they can be tested. It remembers content folders, not every playlist that was opened.

import { baseName, folderKey, normalizeFolderPath, parentPath, shortLocation } from './paths.js';

export { folderKey, normalizeFolderPath };

// base is the base preset the folder uses; null when it has none, undefined while not looked up yet.
// last is the folder that was open inside it, so choosing it again goes back there.
export type RecentFolder = { folder: string; base?: string | null; last?: string };

export type RecentGroup = {
    // Identifies the group, to remember that it is collapsed
    key: string;
    base: string | null;
    // Where the base preset lives: the shared parent of the folders, as a rule
    location: string | null;
    folders: { folder: string; name: string; where: string | null }[];
};

// Reads the saved list, merging duplicates. Older versions saved plain folder paths.
export function parseRecentFolders(raw: string | null): RecentFolder[] {
    if (!raw) return [];
    let data: unknown;
    try {
        data = JSON.parse(raw);
    } catch {
        return [];
    }
    if (!Array.isArray(data)) return [];

    const seen = new Set<string>();
    return data
        .flatMap((entry): RecentFolder[] => {
            if (typeof entry === 'string') return [{ folder: normalizeFolderPath(entry) }];
            if (entry && typeof entry.folder === 'string') {
                const base =
                    typeof entry.base === 'string' || entry.base === null ? entry.base : undefined;
                const recent: RecentFolder = { folder: normalizeFolderPath(entry.folder), base };
                if (typeof entry.last === 'string') recent.last = normalizeFolderPath(entry.last);
                return [recent];
            }
            return [];
        })
        .filter(({ folder }) => {
            const key = folderKey(folder);
            if (!folder || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
}

// Puts the folder first. A base that is not known yet keeps what was remembered before, and so
// does the folder that was open inside it.
export function addRecentFolder(
    recent: RecentFolder[],
    folder: string,
    base: string | null | undefined,
    limit: number,
): RecentFolder[] {
    const clean = normalizeFolderPath(folder);
    const key = folderKey(clean);
    const previous = recent.find((entry) => folderKey(entry.folder) === key);
    const entry: RecentFolder = {
        folder: clean,
        base: base === undefined ? previous?.base : base,
    };
    if (previous?.last) entry.last = previous.last;
    return [entry, ...recent.filter((other) => folderKey(other.folder) !== key)].slice(0, limit);
}

export function removeRecentFolder(recent: RecentFolder[], folder: string): RecentFolder[] {
    const key = folderKey(folder);
    return recent.filter((entry) => folderKey(entry.folder) !== key);
}

export function setRecentBase(
    recent: RecentFolder[],
    folder: string,
    base: string | null,
): RecentFolder[] {
    const key = folderKey(folder);
    return recent.map((entry) => (folderKey(entry.folder) === key ? { ...entry, base } : entry));
}

// Remembers the folder open inside a content folder, without moving it in the list. Opening the
// content folder itself forgets it.
export function setRecentLast(
    recent: RecentFolder[],
    folder: string,
    last: string | null,
): RecentFolder[] {
    const key = folderKey(folder);
    return recent.map((entry) => {
        if (folderKey(entry.folder) !== key) return entry;
        const { last: _previous, ...rest } = entry;
        return last && folderKey(last) !== key
            ? { ...rest, last: normalizeFolderPath(last) }
            : rest;
    });
}

// Folders sharing a base preset form a group, in the order they were used. Groups are ordered by
// their most recently used folder, with the folders that have no base last.
export function groupRecentFolders(recent: RecentFolder[]): RecentGroup[] {
    const groups = new Map<string, RecentGroup>();

    for (const { folder, base } of recent) {
        const key = base ? base.toLowerCase() : '';
        let group = groups.get(key);
        if (!group) {
            group = {
                key,
                base: base ?? null,
                location: base ? parentPath(base) : null,
                folders: [],
            };
            groups.set(key, group);
        }
        group.folders.push({ folder, name: baseName(folder), where: shortLocation(folder) });
    }

    const result = [...groups.values()];
    return [...result.filter((g) => g.base), ...result.filter((g) => !g.base)];
}

export function naturalCompare(a: string, b: string) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
