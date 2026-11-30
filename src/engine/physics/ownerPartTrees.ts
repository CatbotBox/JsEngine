import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../datatypes/aabb";
import {BvhNodes} from "./bvh/bvhNodes";
import {BvhTraversal} from "./bvh/bvhTraversal";
import {PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR} from "./bvh/clusteredBvh";
import {MORTON_CODE_BITS, writeMortonCodes} from "./bvh/morton";
import {NO_ROOT, PlocBuilder} from "./bvh/plocBuilder";
import {RadixSorter} from "./bvh/radixSort";
import type {ColliderParts} from "./colliderParts";
import {ownerOverlapsShape, ownersOverlap} from "./ownerOverlaps";
import type {OwnerSlots} from "./ownerSlots";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {aabbOverlapsAabb} from "./shapes/aabb";
import {shapesOverlap} from "./shapeOverlap";
import type {ShapeRecords} from "./shapeRecords";

export const PART_TREE_MIN_PARTS = 16;
export const NO_PART_TREES = Infinity;

const SMALLEST_TREE_PARTS = 1;
const NODES_PER_LEAF = 2;
const GROWTH_FACTOR = 2;

function builtInternalArea(nodes: BvhNodes, leafCount: number): number {
    const builtArea = nodes.builtArea;
    let area = 0;
    for (let node = leafCount; node < nodes.count; node++) area += builtArea[node];
    return area;
}

export function installPartTrees(snapshot: OwnerSnapshot): OwnerPartTrees {
    return snapshot.partTrees ??= new OwnerPartTrees(snapshot.parts, snapshot.slots);
}

export class PartTree {
    public readonly nodes: BvhNodes;
    public bounds: Float64Array;
    public root = NO_ROOT;
    public leafCount = 0;
    public builtInternalArea = 0;

    public constructor(partCount: number) {
        this.nodes = new BvhNodes();
        this.bounds = new Float64Array(partCount * AABB_STRIDE);
    }

    public copyPartBoundsIfChanged(parts: ColliderParts, slots: OwnerSlots, slot: number): boolean {
        const count = slots.partCount[slot], first = slots.firstPart[slot], byOwner = parts.byOwner, from = parts.bounds;
        if (this.bounds.length < count * AABB_STRIDE) this.bounds = new Float64Array(Math.max(count * AABB_STRIDE, this.bounds.length * GROWTH_FACTOR));
        const to = this.bounds;
        let changed = false;
        for (let k = 0; k < count; k++) {
            const source = byOwner[first + k] * AABB_STRIDE, target = k * AABB_STRIDE;
            for (let i = 0; i < AABB_STRIDE; i++) {
                const value = from[source + i];
                if (to[target + i] === value) continue;
                to[target + i] = value;
                changed = true;
            }
        }
        return changed;
    }

    public refitStillTight(): boolean {
        const nodes = this.nodes;
        return nodes.refittedInternalAreaInCreationOrder(this.bounds, this.leafCount, nodes.count) <= this.builtInternalArea * REBUILD_AREA_FACTOR;
    }
}

class PartTreeBuilder {
    private readonly sorter = new RadixSorter(MORTON_CODE_BITS);
    private readonly ploc = new PlocBuilder(PLOC_WINDOW_RADIUS);
    private ordinals = new Int32Array(0);

    public rebuild(tree: PartTree, count: number): void {
        const sorter = this.sorter, nodes = tree.nodes, bounds = tree.bounds;
        sorter.ensureCapacity(count);
        writeMortonCodes(bounds, this.ordinalsUpTo(count), count, sorter.keys, sorter.values);
        sorter.sort(count);
        nodes.reset(count * NODES_PER_LEAF);
        const sorted = sorter.values;
        for (let k = 0; k < count; k++) nodes.addLeaf(sorted[k], bounds);
        tree.root = this.ploc.rootOverLeaves(nodes, count);
        tree.leafCount = count;
        tree.builtInternalArea = builtInternalArea(nodes, count);
    }

    private ordinalsUpTo(count: number): Int32Array {
        if (this.ordinals.length >= count) return this.ordinals;
        const ordinals = new Int32Array(Math.max(count, this.ordinals.length * GROWTH_FACTOR));
        for (let k = 0; k < ordinals.length; k++) ordinals[k] = k;
        return this.ordinals = ordinals;
    }
}

export class OwnerPartTrees {
    public rebuilds = 0;
    private readonly traversal = new BvhTraversal();
    private readonly trees: (PartTree | undefined)[] = [];
    private builderOrUndefined: PartTreeBuilder | undefined;
    private appliedMinParts = NO_PART_TREES;
    private treeOwners = 0;
    private _outerOrdinals = new Int32Array(0);
    private _innerOrdinals = new Int32Array(0);

    public constructor(private readonly parts: ColliderParts, private readonly slots: OwnerSlots, public minParts: number = PART_TREE_MIN_PARTS) {
    }

    public get hasTrees(): boolean {
        return this.treeOwners > 0;
    }

    public get treeOwnerCount(): number {
        return this.treeOwners;
    }

    public get outerOrdinals(): Int32Array {
        return this._outerOrdinals;
    }

    public get innerOrdinals(): Int32Array {
        return this._innerOrdinals;
    }

    public isTreeOwner(slot: number): boolean {
        return this.slots.partCount[slot] >= this.appliedMinParts;
    }

    public treeOf(slot: number): PartTree {
        return this.trees[slot]!;
    }

    public update(): void {
        const minParts = this.minParts, parts = this.parts, slots = this.slots, counts = slots.partCount;
        if (!(minParts >= SMALLEST_TREE_PARTS)) throw new Error(`OwnerPartTrees.minParts must be at least ${SMALLEST_TREE_PARTS}, got ${minParts}`);
        this.appliedMinParts = minParts;
        this.treeOwners = 0;
        if (parts.count - slots.liveCount < minParts - SMALLEST_TREE_PARTS) return;
        const trees = this.trees, slotEnd = slots.slotEnd;
        while (trees.length < slotEnd) trees.push(undefined);
        let largest = 0;
        for (let slot = 0; slot < slotEnd; slot++) {
            const count = counts[slot];
            if (count < minParts) continue;
            this.updateTree(slot, count);
            this.treeOwners++;
            if (count > largest) largest = count;
        }
        if (this._outerOrdinals.length >= largest) return;
        this._outerOrdinals = new Int32Array(largest);
        this._innerOrdinals = new Int32Array(largest);
    }

    public ordinalsInAabb(slot: number, bounds: Float64Array, offset: number, out: Int32Array): number {
        const tree = this.trees[slot]!;
        return this.traversal.candidatesInAabb(tree.nodes, tree.root, bounds[offset + AABB_MIN_X], bounds[offset + AABB_MIN_Y], bounds[offset + AABB_MIN_Z],
            bounds[offset + AABB_MAX_X], bounds[offset + AABB_MAX_Y], bounds[offset + AABB_MAX_Z], out);
    }

    public ownerOverlapsShape(slot: number, shapes: ShapeRecords, shape: number): boolean {
        const parts = this.parts, slots = this.slots;
        if (!this.isTreeOwner(slot)) return ownerOverlapsShape(parts, slots, slot, shapes, shape);
        const inner = this._innerOrdinals, found = this.ordinalsInAabb(slot, shapes.bounds, shape * AABB_STRIDE, inner);
        const byOwner = parts.byOwner, first = slots.firstPart[slot];
        for (let k = 0; k < found; k++) if (shapesOverlap(parts, byOwner[first + inner[k]], shapes, shape)) return true;
        return false;
    }

    public ownersOverlap(slotA: number, slotB: number): boolean {
        const parts = this.parts, slots = this.slots, byOwner = parts.byOwner, firstA = slots.firstPart[slotA], unionOfB = slotB * AABB_STRIDE;
        if (this.isTreeOwner(slotA)) {
            const outer = this._outerOrdinals, found = this.ordinalsInAabb(slotA, slots.bounds, unionOfB, outer);
            for (let k = 0; k < found; k++) if (this.ownerOverlapsShape(slotB, parts, byOwner[firstA + outer[k]])) return true;
            return false;
        }
        if (!this.isTreeOwner(slotB)) return ownersOverlap(parts, slots, slotA, slotB);
        const endA = firstA + slots.partCount[slotA];
        for (let k = firstA; k < endA; k++) {
            const part = byOwner[k];
            if (aabbOverlapsAabb(parts.bounds, part * AABB_STRIDE, slots.bounds, unionOfB) && this.ownerOverlapsShape(slotB, parts, part)) return true;
        }
        return false;
    }

    private updateTree(slot: number, count: number): void {
        let tree = this.trees[slot];
        if (tree === undefined) tree = this.trees[slot] = new PartTree(count);
        const changed = tree.copyPartBoundsIfChanged(this.parts, this.slots, slot);
        if (tree.leafCount === count && (!changed || tree.refitStillTight())) return;
        this.builderOrUndefined ??= new PartTreeBuilder();
        this.builderOrUndefined.rebuild(tree, count);
        this.rebuilds++;
    }
}
