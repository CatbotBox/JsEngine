import {AABB_STRIDE} from "../../datatypes/aabb";
import {BvhNodes} from "./bvhNodes";
import {BvhTraversal} from "./bvhTraversal";
import {insertLeaf, removeLeaf} from "./leafEdits";
import {MORTON_CODE_BITS, writeMortonCodes} from "./morton";
import type {PairList} from "./pairList";
import {NO_ROOT, PlocBuilder} from "./plocBuilder";
import {RadixSorter} from "./radixSort";
import {RefitOrder} from "./refitOrder";

export const PLOC_WINDOW_RADIUS = 4;
export const REBUILD_AREA_FACTOR = 1.25;
export const SPAWN_REBUILD_SHARE = 0.25;
export const CHURN_REBUILD_SHARE = 0.25;
export const NO_LEAF = -1;

const NODES_PER_LEAF = 2;
const INITIAL_CANDIDATE_CAPACITY = 256;
const INITIAL_ITEM_CAPACITY = 256;
const GROWTH_FACTOR = 2;

export class ClusteredBvh {
    public readonly nodes = new BvhNodes();
    public readonly order = new RefitOrder();
    private readonly sorter = new RadixSorter(MORTON_CODE_BITS);
    private readonly traversal = new BvhTraversal();
    private readonly ploc: PlocBuilder;
    private root = NO_ROOT;
    private leafCount = 0;
    private builtInternalArea = 0;
    private insertsSinceBuild = 0;
    private orderIsCurrent = true;
    private leafOfItem = new Int32Array(INITIAL_ITEM_CAPACITY).fill(NO_LEAF);
    private _candidates = new Int32Array(INITIAL_CANDIDATE_CAPACITY);

    public constructor(windowRadius: number = PLOC_WINDOW_RADIUS, private readonly rebuildAreaFactor: number = REBUILD_AREA_FACTOR,
                       private readonly spawnRebuildShare: number = SPAWN_REBUILD_SHARE, private readonly churnRebuildShare: number = CHURN_REBUILD_SHARE) {
        this.ploc = new PlocBuilder(windowRadius);
    }

    public get candidates(): Int32Array {
        return this._candidates;
    }

    public get leaves(): number {
        return this.leafCount;
    }

    public get rootNode(): number {
        return this.root;
    }

    public leafOf(item: number): number {
        return item < this.leafOfItem.length ? this.leafOfItem[item] : NO_LEAF;
    }

    public rebuild(itemBounds: Float64Array, items: Int32Array, itemCount: number): void {
        const sorter = this.sorter, nodes = this.nodes;
        sorter.ensureCapacity(itemCount);
        writeMortonCodes(itemBounds, items, itemCount, sorter.keys, sorter.values);
        sorter.sort(itemCount);
        nodes.reset(itemCount * NODES_PER_LEAF);
        this.ensureItemCapacity(itemBounds.length / AABB_STRIDE);
        const sortedItems = sorter.values, leafOfItem = this.leafOfItem;
        leafOfItem.fill(NO_LEAF);
        for (let k = 0; k < itemCount; k++) leafOfItem[sortedItems[k]] = nodes.addLeaf(sortedItems[k], itemBounds);
        this.root = this.ploc.rootOverLeaves(nodes, itemCount);
        this.leafCount = itemCount;
        this.order.writeCreationOrder(itemCount, nodes.count);
        this.builtInternalArea = this.order.builtInternalArea(nodes);
        this.insertsSinceBuild = 0;
        this.orderIsCurrent = true;
        this.ensureCandidateCapacity(itemCount);
    }

    public insertsCallForRebuild(insertCount: number, itemCount: number): boolean {
        return insertCount > 0 && (this.leafCount === 0 || insertCount > this.spawnRebuildShare * itemCount);
    }

    public insert(item: number, itemBounds: Float64Array): void {
        this.remove(item);
        this.ensureItemCapacity(item + 1);
        const leaf = this.nodes.addLeaf(item, itemBounds);
        this.leafOfItem[item] = leaf;
        this.root = insertLeaf(this.nodes, this.root, leaf);
        this.leafCount++;
        this.insertsSinceBuild++;
        this.orderIsCurrent = false;
        this.ensureCandidateCapacity(this.leafCount);
    }

    public remove(item: number): void {
        const leaf = this.leafOf(item);
        if (leaf === NO_LEAF) return;
        this.leafOfItem[item] = NO_LEAF;
        this.root = removeLeaf(this.nodes, this.root, leaf);
        this.leafCount--;
        this.orderIsCurrent = false;
    }

    public refitStillTight(itemBounds: Float64Array): boolean {
        if (this.root === NO_ROOT) return true;
        if (this.insertsSinceBuild > this.churnRebuildShare * this.leafCount) return false;
        if (!this.orderIsCurrent) {
            this.order.writeTreeOrder(this.nodes, this.root, this.leafCount);
            this.builtInternalArea = this.order.builtInternalArea(this.nodes);
            this.orderIsCurrent = true;
        }
        return this.order.refittedInternalArea(this.nodes, itemBounds) <= this.builtInternalArea * this.rebuildAreaFactor;
    }

    public candidatePairsInto(out: PairList): void {
        out.clear();
        if (this.root !== NO_ROOT) this.traversal.candidatePairsInto(this.nodes, this.root, out);
    }

    public candidatesInAabb(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
        if (this.root === NO_ROOT) return 0;
        return this.traversal.candidatesInAabb(this.nodes, this.root, minX, minY, minZ, maxX, maxY, maxZ, this._candidates);
    }

    private ensureItemCapacity(itemCount: number): void {
        if (itemCount <= this.leafOfItem.length) return;
        const grown = new Int32Array(Math.max(itemCount, this.leafOfItem.length * GROWTH_FACTOR)).fill(NO_LEAF);
        grown.set(this.leafOfItem);
        this.leafOfItem = grown;
    }

    private ensureCandidateCapacity(leafCount: number): void {
        if (this._candidates.length < leafCount) this._candidates = new Int32Array(Math.max(leafCount, this._candidates.length * GROWTH_FACTOR));
    }
}
