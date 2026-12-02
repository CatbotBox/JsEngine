import type {Entity, World} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {PointerButton} from "@jsengine/engine/input";
import {
    beginTreeRename,
    draggedTreeKeys,
    dragSessionOf,
    isDropAllowed,
    listContextRowOf,
    menuItem,
    movedTreeKeys,
    NO_ROW_INDEX,
    openUiContextMenu,
    planMoves,
    revealTreeNode,
    selectListRow,
    submenuItem,
    topmostKeys,
    treeDropTargetOf,
    treeRowAt,
    UI_MENU_SEPARATOR,
    UiEvents,
    UiList,
    UiListContextRow,
    UiListSelection,
    UiText,
    UiTreeSources,
    UiTreeViewState,
} from "@jsengine/engine/ui";
import type {
    DropTarget,
    SiblingLists,
    UiChooseEvent,
    UiContextMenuEvent,
    UiDropEvent,
    UiDropZone,
    UiMenuItem,
    UiMenuItemDetails,
    UiMoveEvent,
    UiSubmitEvent,
    UiTreeKey,
    UiTreeSource,
} from "@jsengine/engine/ui";
import {GalleryTreeEdits, GalleryTreeLabel, GalleryTreeSiblings, GalleryTreeView, ROOT_SIBLINGS_PARENT} from "./components";

export const GALLERY_TREE_NODES = 10_000;
export const GALLERY_TREE_ROOTS = 20;
export const GALLERY_NODE_KIND = "galleryNode";

const GALLERY_TREE_DEEPEST = 4;
const FEWEST_CHILDREN = 2;
const CHILD_COUNT_CHOICES = 6;
const BRANCH_HASH_MULTIPLIER = 0x9E3779B1;
const NODE_NUMBER_DIGITS = 4;
const NODE_NUMBER_PADDING = "0";
const NODE_KINDS = ["world", "zone", "group", "entity", "part"];
const NO_CHILDREN: readonly number[] = [];
const NOTHING_MOVED: readonly number[] = [];
const NO_OTHER_NODES = "";
const ROOT_PARENT = null;
const ROOT_DEPTH = 0;
const SINGLE_NODE = 1;
const STATUS_SEPARATOR = "  |  ";
const NO_NODE_TEXT = "none";
const TREE_END_TEXT = "the end";
const RENAME_ARROW = " -> ";
const STATUS_COMPONENTS = {read: {gallery: GalleryTreeView, list: UiList, selection: UiListSelection}};
const EVERY_VIEW = {includeEntity: true as const};
const EDITS_COMPONENTS = {read: {edits: GalleryTreeEdits}};
const SAVED_EDITS_COMPONENTS = {write: {edits: GalleryTreeEdits}};
const NO_NODE_DETAILS: UiMenuItemDetails = {disabled: true, disabledReason: "Open the menu on a node to rename, delete or add next to it"};
const ANY_NODE_DETAILS: UiMenuItemDetails = {};

export const RENAME_NODE_ID = "tree.rename";
export const DELETE_NODE_ID = "tree.delete";
export const ADD_CHILD_NODE_ID = "tree.add.child";
export const ADD_SIBLING_NODE_ID = "tree.add.sibling";
export const ADD_ROOT_NODE_ID = "tree.add.root";

export function galleryNodeMenu(onNode: boolean): UiMenuItem[] {
    const nodeDetails = onNode ? ANY_NODE_DETAILS : NO_NODE_DETAILS;
    return [
        menuItem(RENAME_NODE_ID, "Rename", {...nodeDetails, shortcut: "F2"}),
        menuItem(DELETE_NODE_ID, "Delete", nodeDetails),
        UI_MENU_SEPARATOR,
        menuItem("tree.paste", "Paste", {shortcut: "Ctrl+V", disabled: true, disabledReason: "Nothing to paste: the gallery has no clipboard"}),
        UI_MENU_SEPARATOR,
        submenuItem("tree.add", "Add", [
            menuItem(ADD_CHILD_NODE_ID, "Child Node", nodeDetails),
            menuItem(ADD_SIBLING_NODE_ID, "Sibling Node", nodeDetails),
            menuItem(ADD_ROOT_NODE_ID, "Root Node"),
        ]),
    ];
}

function isGalleryKey(key: UiTreeKey): key is number {
    return typeof key === "number";
}

function isGallerySibling(key: UiTreeKey | null): key is number | null {
    return key === null || isGalleryKey(key);
}

function galleryTargetOf(target: DropTarget<UiTreeKey>): DropTarget<number> | undefined {
    const {parent, before} = target;
    return isGallerySibling(parent) && isGallerySibling(before) ? {parent, before} : undefined;
}

function siblingsParentOf(parent: number | null): number {
    return parent === ROOT_PARENT ? ROOT_SIBLINGS_PARENT : parent;
}

function treeParentOf(siblingsParent: number): number | null {
    return siblingsParent === ROOT_SIBLINGS_PARENT ? ROOT_PARENT : siblingsParent;
}

interface SavedSiblings {
    readonly parent: number;
    readonly children: readonly number[];
}

interface SavedLabel {
    readonly key: number;
    readonly label: string;
}

interface SavedTreeEdits {
    readonly siblings: readonly SavedSiblings[];
    readonly labels: readonly SavedLabel[];
}

function hasEdits(edits: SavedTreeEdits): boolean {
    return edits.siblings.length > 0 || edits.labels.length > 0;
}

export class GalleryTree implements UiTreeSource {
    public readonly lists: SiblingLists<number> = new Map();
    public readonly parents: (number | null)[] = [];
    public readonly depths: number[] = [];
    public readonly labels: string[] = [];
    public version = 0;
    private readonly _changedParents = new Set<number | null>();
    private readonly _labeledKeys = new Set<number>();

    public constructor(private readonly _world: World) {
        const roots: number[] = [];
        for (let key = 0; key < GALLERY_TREE_ROOTS; key++) this.place(key, ROOT_PARENT, roots);
        this.lists.set(ROOT_PARENT, roots);
        const queue = [...roots];
        let next = GALLERY_TREE_ROOTS;
        for (let head = 0; head < queue.length && next < GALLERY_TREE_NODES; head++) {
            const parent = queue[head];
            if (this.depths[parent] >= GALLERY_TREE_DEEPEST) continue;
            const children: number[] = [];
            const count = FEWEST_CHILDREN + (Math.imul(parent + 1, BRANCH_HASH_MULTIPLIER) >>> 0) % CHILD_COUNT_CHOICES;
            for (let child = 0; child < count && next < GALLERY_TREE_NODES; child++, next++) {
                this.place(next, parent, children);
                queue.push(next);
            }
            this.lists.set(parent, children);
        }
    }

    public sourcesTreeOf(view: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(view) && entityManager.hasComponent(view, GalleryTreeView);
    }

    public versionOf(): number {
        return this.version;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return this.lists.get(ROOT_PARENT) ?? NO_CHILDREN;
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return isGalleryKey(key) ? this.lists.get(key) ?? NO_CHILDREN : NO_CHILDREN;
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return isGalleryKey(key) ? this.labels[key] : String(key);
    }

    public move(dragged: readonly number[], target: DropTarget<number>): readonly number[] {
        const parentOf = (key: number): number | null => this.parents[key];
        const moved = topmostKeys(dragged, parentOf);
        if (!isDropAllowed(target, new Set(moved), parentOf)) return NOTHING_MOVED;
        const plan = planMoves(this.lists, moved, target);
        if (plan.moves.length === 0) return NOTHING_MOVED;
        for (const [parent, children] of plan.after) {
            this.lists.set(parent, children);
            for (const child of children) this.parents[child] = parent;
            this._changedParents.add(parent);
        }
        this.version++;
        return moved;
    }

    public rename(key: number, label: string): boolean {
        if (label.trim().length === 0 || label === this.labels[key]) return false;
        this.labels[key] = label;
        this._labeledKeys.add(key);
        this.version++;
        return true;
    }

    public add(parent: number | null): number {
        const key = this.labels.length;
        const siblings = [...this.lists.get(parent) ?? NO_CHILDREN];
        this.place(key, parent, siblings);
        this.lists.set(parent, siblings);
        this._changedParents.add(parent);
        this._labeledKeys.add(key);
        this.version++;
        return key;
    }

    public remove(key: number): void {
        const parent = this.parents[key];
        this.lists.set(parent, (this.lists.get(parent) ?? NO_CHILDREN).filter(sibling => sibling !== key));
        this._changedParents.add(parent);
        this.version++;
    }

    public writeEdits(edits: GalleryTreeEdits): void {
        edits.siblings = [...this._changedParents].map(parent => Object.assign(new GalleryTreeSiblings(), {
            parent: siblingsParentOf(parent),
            children: [...this.lists.get(parent) ?? NO_CHILDREN],
        }));
        edits.labels = [...this._labeledKeys].map(key => Object.assign(new GalleryTreeLabel(), {key, label: this.labels[key]}));
    }

    public replayEdits(edits: SavedTreeEdits): void {
        for (const {key, label} of edits.labels) {
            this.labels[key] = label;
            this._labeledKeys.add(key);
        }
        for (const siblings of edits.siblings) {
            const parent = treeParentOf(siblings.parent);
            this.lists.set(parent, [...siblings.children]);
            this._changedParents.add(parent);
            for (const child of siblings.children) {
                this.parents[child] = parent;
                if (this.depths[child] === undefined) this.depths[child] = parent === ROOT_PARENT ? ROOT_DEPTH : (this.depths[parent] ?? ROOT_DEPTH) + 1;
            }
        }
        this.version++;
    }

    private place(key: number, parent: number | null, siblings: number[]): void {
        siblings.push(key);
        this.parents[key] = parent;
        this.depths[key] = parent === ROOT_PARENT ? ROOT_DEPTH : this.depths[parent] + 1;
        this.labels[key] = galleryNodeLabel(key, this.depths[key]);
    }
}

export function galleryNodeLabel(key: number, depth: number): string {
    return `${NODE_KINDS[Math.min(depth, NODE_KINDS.length - 1)]} ${String(key).padStart(NODE_NUMBER_DIGITS, NODE_NUMBER_PADDING)}`;
}

export class GalleryTreeSystem extends GallerySystem {
    private readonly _views = this.createEntityQuery([GalleryTreeView, UiList, UiListSelection]);
    private readonly _changedViews = {includeEntity: true as const, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _contextRow = new UiListContextRow();
    private readonly _editViews = this.createEntityQuery([GalleryTreeView, GalleryTreeEdits]);
    private readonly _addedEdits = {filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _adoptedEdits = new WeakSet<SavedTreeEdits>();
    private readonly _loadedEdits: SavedTreeEdits[] = [];
    private _tree!: GalleryTree;
    private _lastMove = NO_NODE_TEXT;
    private _lastRename = NO_NODE_TEXT;
    private _menuNode: number | undefined;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._tree = new GalleryTree(this.world);
        this.world.resources.getOrCreate(UiTreeSources).add(this._tree);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiTreeSources)?.remove(this._tree);
    }

    onUpdate(): void {
        this.adoptLoadedEdits();
        const events = this.world.resources.getOrCreate(UiEvents);
        const drops = events.of("drop");
        let changed = false;
        for (let i = 0; i < drops.length; i++) {
            if (this.applyDrop(drops[i])) changed = true;
        }
        const moves = events.of("move");
        for (let i = 0; i < moves.length; i++) {
            if (this.applyKeyMove(moves[i])) changed = true;
        }
        const submits = events.of("submit");
        for (let i = 0; i < submits.length; i++) {
            if (this.applyRename(submits[i])) changed = true;
        }
        const chosen = events.of("choose");
        for (let i = 0; i < chosen.length; i++) {
            if (this.applyMenuChoice(chosen[i])) changed = true;
        }
        const menuRequests = events.of("contextMenu");
        for (let i = 0; i < menuRequests.length; i++) this.openNodeMenu(menuRequests[i]);
        if (changed) this.saveEdits();
        this._changedViews.filterLastUpdated = this.lastUpdateStamp;
        this._views.stream(STATUS_COMPONENTS, changed ? EVERY_VIEW : this._changedViews).consume(({entity, gallery, list, selection}) => {
            const status = this.entityManager.getComponent<UiText>(gallery.status, UiText);
            if (status === undefined) return;
            const line = this.statusLine(entity, list.rowCount, selection);
            if (status.text !== line) status.text = line;
        });
    }

    private adoptLoadedEdits(): void {
        const loaded = this._loadedEdits, adopted = this._adoptedEdits;
        loaded.length = 0;
        this._addedEdits.filterLastUpdated = this.lastUpdateStamp;
        this._editViews.stream(EDITS_COMPONENTS, this._addedEdits).consume(({edits}) => {
            if (adopted.has(edits)) return;
            adopted.add(edits);
            if (hasEdits(edits)) loaded.push(edits);
        });
        if (loaded.length > 0) this.rebuildTree(loaded[0]);
    }

    private rebuildTree(edits: SavedTreeEdits): void {
        const sources = this.world.resources.getOrCreate(UiTreeSources);
        sources.remove(this._tree);
        this._tree = new GalleryTree(this.world);
        this._tree.replayEdits(edits);
        sources.add(this._tree);
    }

    private saveEdits(): void {
        this._editViews.stream(SAVED_EDITS_COMPONENTS, EVERY_VIEW).consume(({edits}) => this._tree.writeEdits(edits));
    }

    private openNodeMenu(request: UiContextMenuEvent): void {
        const view = request.target;
        if (!this._tree.sourcesTreeOf(view)) return;
        const found = listContextRowOf(this.world, request, this._contextRow);
        const row = treeRowAt(this.world, view, found.index);
        const node = row !== undefined && isGalleryKey(row.key) ? row.key : undefined;
        const pointed = this.world.resources.getOrCreate(UiEvents).clicked(view, PointerButton.Right);
        const selection = this.entityManager.getComponent<UiListSelection>(view, UiListSelection);
        if (node !== undefined && pointed && selection?.isSelected(found.index) === false) selectListRow(this.world, view, found.index);
        this._menuNode = node;
        openUiContextMenu(this.world, view, galleryNodeMenu(node !== undefined), found.x, found.y);
    }

    private applyMenuChoice(choice: UiChooseEvent): boolean {
        const view = choice.target, node = this._menuNode;
        if (!this._tree.sourcesTreeOf(view)) return false;
        if (choice.id === ADD_ROOT_NODE_ID) return this.reveal(view, this._tree.add(ROOT_PARENT));
        if (node === undefined) return false;
        switch (choice.id) {
            case RENAME_NODE_ID:
                beginTreeRename(this.world, view, node);
                return false;
            case DELETE_NODE_ID:
                this._tree.remove(node);
                return true;
            case ADD_CHILD_NODE_ID:
                return this.reveal(view, this._tree.add(node));
            case ADD_SIBLING_NODE_ID:
                return this.reveal(view, this._tree.add(this._tree.parents[node]));
            default:
                return false;
        }
    }

    private reveal(view: Entity, node: number): boolean {
        revealTreeNode(this.world, view, node);
        return true;
    }

    private applyDrop(drop: UiDropEvent): boolean {
        const view = drop.target;
        const session = dragSessionOf(this.world);
        if (session.source !== view || session.kind !== GALLERY_NODE_KIND) return false;
        return this.moveNodes(view, draggedTreeKeys(this.world, view), drop.index, drop.zone);
    }

    private applyKeyMove(move: UiMoveEvent): boolean {
        return this.moveNodes(move.target, movedTreeKeys(this.world, move.target), move.index, move.zone);
    }

    private moveNodes(view: Entity, keys: readonly UiTreeKey[], index: number, zone: UiDropZone): boolean {
        if (!this._tree.sourcesTreeOf(view)) return false;
        const found = treeDropTargetOf(this.world, view, index, zone);
        const target = found === undefined ? undefined : galleryTargetOf(found);
        const nodes = keys.filter(isGalleryKey);
        if (target === undefined || nodes.length === 0) return false;
        const rowText = this.rowText(view, index);
        const moved = this._tree.move(nodes, target);
        if (moved.length === 0) return false;
        revealTreeNode(this.world, view, moved[0]);
        const others = moved.length > SINGLE_NODE ? ` +${moved.length - SINGLE_NODE}` : NO_OTHER_NODES;
        this._lastMove = `${this._tree.labels[moved[0]]}${others} ${zone} ${rowText}`;
        return true;
    }

    private applyRename(submit: UiSubmitEvent): boolean {
        const view = submit.target;
        if (!this._tree.sourcesTreeOf(view)) return false;
        const state = this.entityManager.getComponent<UiTreeViewState>(view, UiTreeViewState);
        const key = state?.renamedKey;
        if (state === undefined || key === undefined || !isGalleryKey(key)) return false;
        const previous = this._tree.labels[key];
        if (!this._tree.rename(key, state.renameText)) return false;
        revealTreeNode(this.world, view, key);
        this._lastRename = `${previous}${RENAME_ARROW}${state.renameText}`;
        return true;
    }

    private rowText(view: Entity, index: number): string {
        if (index === NO_ROW_INDEX) return TREE_END_TEXT;
        const row = treeRowAt(this.world, view, index);
        return row === undefined ? NO_NODE_TEXT : this._tree.labelOf(view, row.key);
    }

    private statusLine(view: Entity, rowCount: number, selection: Readonly<Pick<UiListSelection, "selected" | "cursor">>): string {
        const cursor = treeRowAt(this.world, view, selection.cursor);
        const cursorText = cursor === undefined ? NO_NODE_TEXT : this._tree.labelOf(view, cursor.key);
        return [`${rowCount} of ${GALLERY_TREE_NODES} nodes shown`, `${selection.selected.length} selected`, `cursor ${cursorText}`, `last move ${this._lastMove}`, `last rename ${this._lastRename}`].join(STATUS_SEPARATOR);
    }
}
