import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb} from "../shapes/aabb";
import {BvhNodes} from "./bvhNodes";
import {BvhTraversal} from "./bvhTraversal";
import {PairList} from "./pairList";

const NODES_PER_LEAF = 2;
const CHAIN_LENGTH = 600;
const OVERLAP_STEP = 0.5;

function chainOver(xs: readonly number[]): {nodes: BvhNodes, root: number} {
    const bounds = new Float64Array(xs.length * AABB_STRIDE), nodes = new BvhNodes();
    xs.forEach((x, i) => writeAabb(bounds, i * AABB_STRIDE, x, 0, 0, x + 1, 1, 1));
    nodes.reset(xs.length * NODES_PER_LEAF);
    let root = nodes.addLeaf(0, bounds);
    for (let i = 1; i < xs.length; i++) root = nodes.addParent(root, nodes.addLeaf(i, bounds));
    return {nodes, root};
}

function sortedPairs(list: PairList): string[] {
    return Array.from({length: list.pairCount}, (_, k) => `${list.pairA[k]}-${list.pairB[k]}`).sort();
}

describe("BvhTraversal", () => {
    test("pairs every overlapping leaf pair once, smaller item first, and never a leaf with itself", () => {
        const {nodes, root} = chainOver([0, 0.5, 5, 1.5]);
        const out = new PairList();
        new BvhTraversal().candidatePairsInto(nodes, root, out);
        expect(sortedPairs(out)).toEqual(["0-1", "1-3"]);
    });

    test("a single leaf has no pairs", () => {
        const {nodes, root} = chainOver([0]);
        const out = new PairList();
        new BvhTraversal().candidatePairsInto(nodes, root, out);
        expect(out.pairCount).toBe(0);
    });

    test("finds the leaves whose boxes touch a query box", () => {
        const xs = [0, 2, 4, 6];
        const {nodes, root} = chainOver(xs);
        const out = new Int32Array(xs.length);
        const found = new BvhTraversal().candidatesInAabb(nodes, root, 3, 0, 0, 5, 1, 1, out);
        expect(Array.from(out.subarray(0, found)).sort()).toEqual([1, 2]);
    });

    test("deep trees grow the explicit stack instead of overflowing it", () => {
        const xs = Array.from({length: CHAIN_LENGTH}, (_, i) => i * OVERLAP_STEP);
        const {nodes, root} = chainOver(xs);
        const traversal = new BvhTraversal(), out = new PairList(), candidates = new Int32Array(CHAIN_LENGTH);
        traversal.candidatePairsInto(nodes, root, out);
        expect(out.pairCount).toBe(CHAIN_LENGTH - 1 + CHAIN_LENGTH - 2);
        expect(traversal.candidatesInAabb(nodes, root, 0, 0, 0, CHAIN_LENGTH, 1, 1, candidates)).toBe(CHAIN_LENGTH);
    });
});
