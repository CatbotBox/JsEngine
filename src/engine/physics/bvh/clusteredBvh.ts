import {BvhNodes} from "./bvhNodes";
import {BvhTraversal} from "./bvhTraversal";
import {writeMortonCodes} from "./morton";
import type {PairList} from "./pairList";
import {NO_ROOT, PlocBuilder} from "./plocBuilder";
import {RadixSorter} from "./radixSort";

export const PLOC_WINDOW_RADIUS = 4;
export const REBUILD_AREA_FACTOR = 1.25;

const NODES_PER_LEAF = 2;
const INITIAL_CANDIDATE_CAPACITY = 256;

export class ClusteredBvh {
    private readonly nodes = new BvhNodes();
    private readonly sorter = new RadixSorter();
    private readonly traversal = new BvhTraversal();
    private readonly ploc: PlocBuilder;
    private root = NO_ROOT;
    private leafCount = 0;
    private builtInternalArea = 0;
    private _candidates = new Int32Array(INITIAL_CANDIDATE_CAPACITY);

    public constructor(windowRadius: number = PLOC_WINDOW_RADIUS, private readonly rebuildAreaFactor: number = REBUILD_AREA_FACTOR) {
        this.ploc = new PlocBuilder(windowRadius);
    }

    public get candidates(): Int32Array {
        return this._candidates;
    }

    public get leaves(): number {
        return this.leafCount;
    }

    public rebuild(itemBounds: Float64Array, items: Int32Array, itemCount: number): void {
        const sorter = this.sorter, nodes = this.nodes;
        sorter.ensureCapacity(itemCount);
        writeMortonCodes(itemBounds, items, itemCount, sorter.keys, sorter.values);
        sorter.sort(itemCount);
        nodes.reset(itemCount * NODES_PER_LEAF);
        const sortedItems = sorter.values;
        for (let k = 0; k < itemCount; k++) nodes.addLeaf(sortedItems[k], itemBounds);
        this.root = this.ploc.rootOverLeaves(nodes, itemCount);
        this.leafCount = itemCount;
        this.builtInternalArea = nodes.internalArea(itemCount);
        if (this._candidates.length < itemCount) this._candidates = new Int32Array(itemCount);
    }

    public refitStillTight(itemBounds: Float64Array): boolean {
        if (this.root === NO_ROOT) return true;
        return this.nodes.refittedInternalArea(itemBounds, this.leafCount) <= this.builtInternalArea * this.rebuildAreaFactor;
    }

    public candidatePairsInto(out: PairList): void {
        out.clear();
        if (this.root !== NO_ROOT) this.traversal.candidatePairsInto(this.nodes, this.root, out);
    }

    public candidatesInAabb(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
        if (this.root === NO_ROOT) return 0;
        return this.traversal.candidatesInAabb(this.nodes, this.root, minX, minY, minZ, maxX, maxY, maxZ, this._candidates);
    }
}
