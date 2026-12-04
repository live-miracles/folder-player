import type { SubfolderEntry } from './types.js';
import { baseName, folderKey, normalizeFolderPath, parentPath, pathFromRoot } from './paths.js';

// The folder tree in the sidebar: the content folder and what is inside it, one level at a time.
// A level is listed only when it is opened, because the folders may be on a network share. A
// playlist is a leaf, since nothing inside one is a playlist.

type TreeNode = {
    path: string;
    name: string;
    isPlaylist: boolean;
    children: TreeNode[] | null; // null until listed
    expanded: boolean;
    loading: boolean;
    error: string | null;
    pending: Promise<void> | null; // the listing in progress
};

export type FolderTreeOptions = {
    // A row was chosen; the owner opens the folder, then calls select()
    onSelect: (path: string) => void;
    // The "up one level" button on the content folder
    onUp: (root: string) => void;
    onExpandedChange: (paths: string[]) => void;
    listSubfolders: (path: string) => Promise<SubfolderEntry[]>;
};

export class FolderTree {
    private root: TreeNode | null = null;
    private nodes = new Map<string, TreeNode>();
    private selected = '';
    private dirty = '';
    private generation = 0;

    constructor(
        private readonly list: HTMLElement,
        private readonly options: FolderTreeOptions,
    ) {
        list.addEventListener('click', (event) => this.onClick(event));
        list.addEventListener('keydown', (event) => this.onKeyDown(event));
    }

    getRoot() {
        return this.root?.path ?? '';
    }

    // Shows a content folder: opens it unless it is a playlist
    setRoot(path: string, isPlaylist = false) {
        this.generation++;
        this.nodes.clear();
        this.selected = '';
        this.dirty = '';
        this.root = null;

        const clean = normalizeFolderPath(path);
        if (clean) {
            this.root = this.makeNode(clean, baseName(clean), isPlaylist);
            this.root.expanded = !isPlaylist;
        }
        this.render();
        if (this.root && !isPlaylist) void this.load(this.root);
    }

    // The content folder turned out to be a playlist (or stopped being one)
    markPlaylist(path: string, isPlaylist: boolean) {
        const node = this.nodes.get(folderKey(path));
        if (!node || node.isPlaylist === isPlaylist) return;

        node.isPlaylist = isPlaylist;
        if (isPlaylist) node.expanded = false;
        else if (node.children === null) void this.load(node);
        this.render();
        this.notifyExpanded();
    }

    select(path: string) {
        this.selected = path ? folderKey(path) : '';
        this.render();
        this.list
            .querySelector('.tree-row.is-selected')
            ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    // Shows a dot on the folder that has unsaved edits
    setDirty(path: string) {
        const key = path ? folderKey(path) : '';
        if (key === this.dirty) return;
        this.dirty = key;
        this.render();
    }

    // Opens every folder between the content folder and the path, so the path is visible. Stops
    // at a folder that can't be listed.
    async reveal(path: string) {
        if (!this.root) return;
        const generation = this.generation;
        const chain = pathFromRoot(this.root.path, path);

        for (const folder of chain.slice(0, -1)) {
            const node = this.nodes.get(folderKey(folder));
            if (!node || node.isPlaylist) return;
            if (!node.expanded) {
                node.expanded = true;
                this.render();
            }
            if (node.children === null) await this.load(node);
            if (generation !== this.generation || node.error) return;
        }
        this.notifyExpanded();
    }

    // Opens the folders that were open before, parents first
    async restoreExpanded(paths: string[]) {
        if (!this.root) return;
        const generation = this.generation;
        const ordered = [...paths].sort((a, b) => a.length - b.length);

        for (const path of ordered) {
            // A folder is only known once the folder it is in has been listed
            const parent = parentPath(path);
            await (parent ? this.nodes.get(folderKey(parent))?.pending : null);
            if (generation !== this.generation) return;

            const node = this.nodes.get(folderKey(path));
            if (!node || node.isPlaylist || node.expanded) continue;
            node.expanded = true;
            this.render();
            if (node.children === null) await this.load(node);
            if (generation !== this.generation) return;
        }
        this.notifyExpanded();
    }

    // Lists a folder again, keeping what is open inside it
    reload(path: string) {
        const node = this.nodes.get(folderKey(path));
        if (node && !node.isPlaylist) void this.load(node);
    }

    getExpanded() {
        return [...this.nodes.values()].filter((node) => node.expanded).map((node) => node.path);
    }

    private makeNode(path: string, name: string, isPlaylist: boolean): TreeNode {
        const node: TreeNode = {
            path,
            name,
            isPlaylist,
            children: null,
            expanded: false,
            loading: false,
            error: null,
            pending: null,
        };
        this.nodes.set(folderKey(path), node);
        return node;
    }

    // Lists a folder; a listing that is already running is waited for, not started again
    private load(node: TreeNode) {
        node.pending ??= this.list_(node).finally(() => {
            node.pending = null;
        });
        return node.pending;
    }

    private async list_(node: TreeNode) {
        const generation = this.generation;
        node.loading = true;
        node.error = null;
        this.render();

        try {
            const entries = await this.options.listSubfolders(node.path);
            if (generation !== this.generation) return;

            const previous = new Map(
                (node.children ?? []).map((child) => [folderKey(child.path), child]),
            );
            node.children = entries.map((entry) => {
                const old = previous.get(folderKey(entry.path));
                if (old) {
                    old.isPlaylist = entry.isPlaylist;
                    if (entry.isPlaylist) old.expanded = false;
                    return old;
                }
                return this.makeNode(entry.path, entry.name, entry.isPlaylist);
            });
            // Folders that are gone from the listing leave the tree
            for (const [key, old] of previous) {
                if (!node.children.includes(old)) this.forget(key, old);
            }
        } catch (err) {
            if (generation !== this.generation) return;
            node.error = String(err instanceof Error ? err.message : err).replace(
                /^Error invoking remote method '[^']+': (Error: )?/,
                '',
            );
        } finally {
            if (generation === this.generation) {
                node.loading = false;
                this.render();
            }
        }
    }

    private forget(key: string, node: TreeNode) {
        this.nodes.delete(key);
        for (const child of node.children ?? []) this.forget(folderKey(child.path), child);
    }

    private notifyExpanded() {
        this.options.onExpandedChange(this.getExpanded());
    }

    private toggle(node: TreeNode) {
        if (node.isPlaylist) return;
        node.expanded = !node.expanded;
        this.render();
        if (node.expanded && (node.children === null || node.error)) void this.load(node);
        this.notifyExpanded();
    }

    private onClick(event: MouseEvent) {
        const target = event.target as HTMLElement;
        const row = target.closest<HTMLElement>('.tree-row');
        if (!row) return;
        const node = this.nodes.get(folderKey(row.dataset.path ?? ''));
        if (!node) return;

        const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
        if (action === 'up') this.options.onUp(node.path);
        else if (action === 'toggle') this.toggle(node);
        else if (action === 'retry') void this.load(node);
        else if (row.dataset.kind === 'folder') {
            this.options.onSelect(node.path);
            // A folder opens when it is chosen, like in a file explorer
            if (!node.isPlaylist && !node.expanded) this.toggle(node);
        }
    }

    private onKeyDown(event: KeyboardEvent) {
        const row = (event.target as HTMLElement).closest<HTMLElement>('.tree-row');
        if (!row || event.target !== row) return;
        const node = this.nodes.get(folderKey(row.dataset.path ?? ''));
        if (!node) return;

        const rows = Array.from(this.list.querySelectorAll<HTMLElement>('.tree-row'));
        const index = rows.indexOf(row);
        const focus = (target?: HTMLElement) => {
            if (!target) return;
            event.preventDefault();
            target.focus();
        };

        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (row.dataset.kind === 'folder') this.options.onSelect(node.path);
            else if (row.dataset.action === 'retry') void this.load(node);
        } else if (event.key === 'ArrowDown') {
            focus(rows[index + 1]);
        } else if (event.key === 'ArrowUp') {
            focus(rows[index - 1]);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            if (!node.isPlaylist && !node.expanded) this.toggle(node);
            else focus(rows[index + 1]);
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            if (!node.isPlaylist && node.expanded) this.toggle(node);
            else {
                const parent = parentPath(node.path);
                focus(
                    rows.find(
                        (r) => parent && folderKey(r.dataset.path ?? '') === folderKey(parent),
                    ),
                );
            }
        }
    }

    private render() {
        const focused = document.activeElement as HTMLElement | null;
        const focusedPath = this.list.contains(focused) ? focused?.dataset.path : undefined;
        const focusedKind = focused?.dataset.kind;

        this.list.innerHTML = '';
        if (this.root) this.renderNode(this.root, 0);
        (window as any).lucide?.createIcons();

        if (focusedPath) {
            const rows = this.list.querySelectorAll<HTMLElement>('.tree-row');
            Array.from(rows)
                .find((row) => row.dataset.path === focusedPath && row.dataset.kind === focusedKind)
                ?.focus();
        }
    }

    private renderNode(node: TreeNode, depth: number) {
        const key = folderKey(node.path);
        const isRoot = node === this.root;
        const li = document.createElement('li');
        li.setAttribute('role', 'treeitem');
        li.setAttribute('aria-level', String(depth + 1));
        if (!node.isPlaylist) li.setAttribute('aria-expanded', String(node.expanded));

        const row = document.createElement('div');
        row.className = `tree-row${key === this.selected ? ' is-selected' : ''}`;
        row.tabIndex = 0;
        row.dataset.path = node.path;
        row.dataset.kind = 'folder';
        row.title = node.path;
        row.style.paddingLeft = `${4 + depth * 14}px`;

        const icon = node.isPlaylist ? 'film' : node.expanded ? 'folder-open' : 'folder';
        const iconClass = node.isPlaylist ? 'text-accent-ink' : 'text-ink-faint';
        const twisty = node.isPlaylist
            ? '<span class="w-[18px] shrink-0"></span>'
            : `<span class="tree-twisty" data-action="toggle" aria-hidden="true"><i data-lucide="${
                  node.loading ? 'loader-circle' : node.expanded ? 'chevron-down' : 'chevron-right'
              }" class="${node.loading ? 'animate-spin' : ''}"></i></span>`;
        row.innerHTML = `${twisty}<i data-lucide="${icon}" class="${iconClass}"></i><span class="min-w-0 flex-1 truncate"></span>`;
        row.querySelector('span.truncate')!.textContent = node.name;

        if (key === this.dirty) {
            const dot = document.createElement('span');
            dot.className = 'tree-dot';
            dot.title = 'Unsaved changes';
            row.appendChild(dot);
        }
        if (isRoot && parentPath(node.path)) {
            const up = document.createElement('span');
            up.className = 'tree-action';
            up.dataset.action = 'up';
            up.title = 'Up one level';
            up.innerHTML = '<i data-lucide="folder-up"></i>';
            row.appendChild(up);
        }
        li.appendChild(row);

        if (node.expanded && !node.isPlaylist) {
            const group = document.createElement('ul');
            group.setAttribute('role', 'group');
            if (node.error) {
                group.appendChild(
                    this.renderNote(node, depth + 1, 'circle-alert', node.error, true),
                );
            } else if (node.children?.length === 0 && !node.loading) {
                group.appendChild(this.renderNote(node, depth + 1, null, 'No folders', false));
            }
            for (const child of node.children ?? []) {
                const item = this.renderNode(child, depth + 1);
                group.appendChild(item);
            }
            li.appendChild(group);
        }

        if (depth === 0) this.list.appendChild(li);
        return li;
    }

    private renderNote(
        node: TreeNode,
        depth: number,
        icon: string | null,
        text: string,
        isError: boolean,
    ) {
        const li = document.createElement('li');
        li.setAttribute('role', 'none');
        const row = document.createElement('div');
        row.className = `tree-row is-muted${isError ? ' is-error' : ''}`;
        row.style.paddingLeft = `${4 + depth * 14 + 18}px`;
        row.dataset.path = node.path;
        if (isError) {
            row.tabIndex = 0;
            row.dataset.action = 'retry';
            row.dataset.kind = 'note';
            row.title = `${text}\nClick to try again`;
        }
        row.innerHTML = `${icon ? `<i data-lucide="${icon}"></i>` : ''}<span class="min-w-0 flex-1 truncate text-xs"></span>`;
        row.querySelector('span')!.textContent = isError
            ? "Can't open this folder. Try again"
            : text;
        li.appendChild(row);
        return li;
    }
}
