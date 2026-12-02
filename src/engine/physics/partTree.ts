import {AABB_STRIDE} from "../datatypes/aabb";
import {BvhNodes} from "./bvh/bvhNodes";
import {PLOC_WINDOW_RADIUS, REBUILD_AREA_FACTOR} from "./bvh/clusteredBvh";
import {MORTON_CODE_BITS, writeMortonCodes} from "./bvh/morton";
import {NO_ROOT, PlocBuilder} from "./bvh/plocBuilder";
import {RadixSorter} from "./bvh/radixSort";
import type {ColliderParts} from "./colliderParts";
import type {OwnerSlots} from "./ownerSlots";

const NODES_PER_LEAF = 2;
const GROWTH_FACTOR = 2;

function builtInternalArea(nodes: BvhNodes, leafCount: number): number {
    const builtArea = nodes.builtArea;
    let area = 0;
    for (let node = leafCount; node < nodes.count; node++) area += builtArea[node];
    return area;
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

export class PartTreeBuilder {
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
