import type {Entity, World} from "@jsengine/engine/core";
import {isDropAllowed, planMoves, topmostKeys} from "@jsengine/engine/ui";
import type {DropTarget, SiblingLists, UiTreeKey, UiTreeSource} from "@jsengine/engine/ui";
import {GalleryTreeEdits, GalleryTreeLabel, GalleryTreeSiblings, GalleryTreeView, ROOT_SIBLINGS_PARENT} from "./components";

export const GALLERY_TREE_NODES = 10_000;
export const GALLERY_TREE_ROOTS = 20;

const GALLERY_TREE_DEEPEST = 4;
const FEWEST_CHILDREN = 2;
const CHILD_COUNT_CHOICES = 6;
const BRANCH_HASH_MULTIPLIER = 0x9E3779B1;
const NODE_NUMBER_DIGITS = 4;
const NODE_NUMBER_PADDING = "0";
const NODE_KINDS = ["world", "zone", "group", "entity", "part"];
const NO_CHILDREN: readonly number[] = [];
const NOTHING_MOVED: readonly number[] = [];
export const ROOT_PARENT = null;
const ROOT_DEPTH = 0;

export function isGalleryKey(key: UiTreeKey): key is number {
    return typeof key === "number";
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

export interface SavedTreeEdits {
    readonly siblings: readonly SavedSiblings[];
    readonly labels: readonly SavedLabel[];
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
