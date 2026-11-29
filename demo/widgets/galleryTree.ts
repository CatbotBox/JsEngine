import {System} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {
    draggedTreeKeys,
    dragSessionOf,
    isDropAllowed,
    movedTreeKeys,
    NO_ROW_INDEX,
    planMoves,
    revealTreeNode,
    topmostKeys,
    treeDropTargetOf,
    treeRowAt,
    UiEvents,
    UiList,
    UiListSelection,
    UiText,
    UiTreeSources,
    UiTreeViewState,
} from "@jsengine/engine/ui";
import type {DropTarget, SiblingLists, UiDropEvent, UiDropZone, UiMoveEvent, UiSubmitEvent, UiTreeKey, UiTreeSource} from "@jsengine/engine/ui";
import {GalleryTreeView} from "./components";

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

export class GalleryTree implements UiTreeSource {
    public readonly lists: SiblingLists<number> = new Map();
    public readonly parents: (number | null)[] = [];
    public readonly depths: number[] = [];
    public readonly labels: string[] = [];
    public version = 0;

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
        }
        this.version++;
        return moved;
    }

    public rename(key: number, label: string): boolean {
        if (label.trim().length === 0 || label === this.labels[key]) return false;
        this.labels[key] = label;
        this.version++;
        return true;
    }

    private place(key: number, parent: number | null, siblings: number[]): void {
        siblings.push(key);
        this.parents[key] = parent;
        this.depths[key] = parent === ROOT_PARENT ? ROOT_DEPTH : this.depths[parent] + 1;
        this.labels[key] = galleryNodeLabel(key, this.depths[key]);
    }
}

export function galleryNodeLabel(key: number, depth: number): string {
    return `${NODE_KINDS[depth]} ${String(key).padStart(NODE_NUMBER_DIGITS, NODE_NUMBER_PADDING)}`;
}

export class GalleryTreeSystem extends System {
    private readonly _views = this.createEntityQuery([GalleryTreeView, UiList, UiListSelection]);
    private readonly _changedViews = {includeEntity: true as const, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private _tree!: GalleryTree;
    private _lastMove = NO_NODE_TEXT;
    private _lastRename = NO_NODE_TEXT;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._tree = new GalleryTree(this.world);
        this.world.resources.getOrCreate(UiTreeSources).add(this._tree);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiTreeSources)?.remove(this._tree);
    }

    onUpdate(): void {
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
        this._changedViews.filterLastUpdated = this.lastUpdateStamp;
        this._views.stream(STATUS_COMPONENTS, changed ? EVERY_VIEW : this._changedViews).consume(({entity, gallery, list, selection}) => {
            const status = this.entityManager.getComponent<UiText>(gallery.status, UiText);
            if (status === undefined) return;
            const line = this.statusLine(entity, list.rowCount, selection);
            if (status.text !== line) status.text = line;
        });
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
