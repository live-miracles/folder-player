// The recent folders list on the home page: what is remembered and how it is grouped.
// Pure functions with no DOM, so they can be tested.

// base is the base preset the folder uses; null when it has none, undefined while not looked up yet
export type RecentFolder = { folder: string; base?: string | null };

export type RecentGroup = {
    base: string | null;
    // Where the base preset lives: the shared parent of the folders, as a rule
    location: string | null;
    // depth is how many other folders of the group this one is inside
    folders: { folder: string; label: string; depth: number }[];
};

// Trims the path and drops trailing separators, so a folder with and without a closing backslash
// is one folder. A drive or filesystem root keeps its separator.
export function normalizeFolderPath(folder: string) {
    const trimmed = folder.trim();
    const stripped = trimmed.replace(/[\\/]+$/, '');
    if (stripped === '' || /^[a-zA-Z]:$/.test(stripped)) {
        return trimmed.slice(0, stripped.length + 1);
    }
    return stripped;
}

// Windows paths ignore case, so folders that differ only by case are the same folder
export function folderKey(folder: string) {
    return normalizeFolderPath(folder).toLowerCase();
}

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
                return [{ folder: normalizeFolderPath(entry.folder), base }];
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

// Puts the folder first. A base that is not known yet keeps what was remembered before.
export function addRecentFolder(
    recent: RecentFolder[],
    folder: string,
    base: string | null | undefined,
    limit: number,
): RecentFolder[] {
    const clean = normalizeFolderPath(folder);
    const key = folderKey(clean);
    const previous = recent.find((entry) => folderKey(entry.folder) === key);
    const entry = { folder: clean, base: base === undefined ? previous?.base : base };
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

// Folders sharing a base preset form a group. Groups are ordered by their most recently used
// folder, with the folders that have no base last. Folders inside a group are in natural order,
// so Day 2 comes before Day 10, and a folder that is inside another folder of the group sits
// below it, one level deeper.
export function groupRecentFolders(recent: RecentFolder[]): RecentGroup[] {
    const groups = new Map<
        string,
        { base: string | null; location: string | null; paths: string[] }
    >();

    for (const { folder, base } of recent) {
        const key = base ? base.toLowerCase() : '';
        let group = groups.get(key);
        if (!group) {
            group = { base: base ?? null, location: base ? parentPath(base) : null, paths: [] };
            groups.set(key, group);
        }
        group.paths.push(folder);
    }

    const result = [...groups.values()].map(({ base, location, paths }): RecentGroup => {
        // Folders inside another folder of the list are its children. The folder holding the base
        // preset is their parent too, even when it is not in the list itself.
        const nodes: PathNode[] = paths.map((folder, rank) => ({
            folder,
            rank,
            virtual: false,
            children: [],
        }));
        const holdsFolders = location && paths.some((folder) => below(folder, location) !== null);
        if (location && holdsFolders && !paths.some((p) => folderKey(p) === folderKey(location))) {
            nodes.push({ folder: location, rank: Infinity, virtual: true, children: [] });
        }

        const roots: PathNode[] = [];
        const parents: PathNode[] = []; // the folders above the one being added, nearest last
        for (const node of nodes.sort((a, b) => comparePaths(a.folder, b.folder))) {
            while (
                parents.length > 0 &&
                below(node.folder, parents[parents.length - 1]!.folder) === null
            ) {
                parents.pop();
            }
            (parents[parents.length - 1]?.children ?? roots).push(node);
            parents.push(node);
        }

        // Folders on their own go by when they were last used; the children of a folder, in natural
        // order. A folder counts as used when anything inside it was.
        const lastUsed = (node: PathNode): number =>
            Math.min(node.rank, ...node.children.map(lastUsed));
        roots.sort((a, b) => lastUsed(a) - lastUsed(b));

        const folders: RecentGroup['folders'] = [];
        const add = (node: PathNode, parent: PathNode | null, depth: number) => {
            if (!node.virtual) {
                const label = parent
                    ? below(node.folder, parent.folder)!
                    : relativeLabel(node.folder, location);
                folders.push({ folder: node.folder, label, depth });
            }
            for (const child of node.children) {
                add(child, node, node.virtual ? depth : depth + 1);
            }
        };
        roots.forEach((root) => add(root, null, 0));
        return { base, location, folders };
    });

    return [...result.filter((g) => g.base), ...result.filter((g) => !g.base)];
}

// A folder of the list, with the listed folders inside it. rank is where it is in the list of
// recent folders, most recent first; a virtual folder is only a parent, not shown.
type PathNode = { folder: string; rank: number; virtual: boolean; children: PathNode[] };

export function naturalCompare(a: string, b: string) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

// Natural order one folder name at a time, so a folder is followed by what is inside it
function comparePaths(a: string, b: string) {
    const left = a.split(/[\\/]+/);
    const right = b.split(/[\\/]+/);
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
        const order = naturalCompare(left[i]!, right[i]!);
        if (order !== 0) return order;
    }
    return left.length - right.length;
}

function parentPath(filePath: string) {
    const end = filePath.search(/[\\/][^\\/]*$/);
    return end > 0 ? filePath.slice(0, end) : null;
}

function baseName(folderPath: string) {
    return (
        folderPath
            .replace(/[\\/]+$/, '')
            .split(/[\\/]/)
            .pop() || folderPath
    );
}

// The path of folder below root ("Day 1"), or null when folder is not inside root
function below(folder: string, root: string) {
    const trimmed = root.replace(/[\\/]+$/, '');
    if (
        folder.length > trimmed.length &&
        folder.toLowerCase().startsWith(trimmed.toLowerCase()) &&
        /[\\/]/.test(folder.charAt(trimmed.length))
    ) {
        return folder.slice(trimmed.length + 1);
    }
    return null;
}

// The folder's path below the group's location ("Day 1"), or the whole path when it is elsewhere
function relativeLabel(folder: string, location: string | null) {
    if (!location) return folder;
    if (folderKey(folder) === folderKey(location)) return baseName(folder);
    return below(folder, location) ?? folder;
}
