import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb} from "../shapes/aabb";
import {BvhNodes} from "./bvhNodes";
import {NO_ROOT, PlocBuilder} from "./plocBuilder";

const WINDOW_RADIUS = 4;
const NODES_PER_LEAF = 2;
const LINE_ITEMS = 300;
const SCRAMBLE_STRIDE = 37;

function leavesAlongX(xs: readonly number[]): BvhNodes {
    const bounds = new Float64Array(xs.length * AABB_STRIDE), nodes = new BvhNodes();
    xs.forEach((x, i) => writeAabb(bounds, i * AABB_STRIDE, x, 0, 0, x + 1, 1, 1));
    nodes.reset(xs.length * NODES_PER_LEAF);
    xs.forEach((_, i) => nodes.addLeaf(i, bounds));
    return nodes;
}

function rootOver(nodes: BvhNodes): number {
    return new PlocBuilder(WINDOW_RADIUS).rootOverLeaves(nodes, nodes.count);
}

function leavesUnder(nodes: BvhNodes, node: number, out: number[]): number[] {
    if (nodes.isLeaf(node)) out.push(nodes.item[node]);
    else {
        expect(nodes.left[node]).toBeLessThan(node);
        expect(nodes.right[node]).toBeLessThan(node);
        leavesUnder(nodes, nodes.left[node], out);
        leavesUnder(nodes, nodes.right[node], out);
    }
    return out;
}

describe("PlocBuilder", () => {
    test("no leaves give no root, one leaf is the root", () => {
        expect(rootOver(leavesAlongX([]))).toBe(NO_ROOT);
        expect(rootOver(leavesAlongX([5]))).toBe(0);
    });

    test("neighbours merge first: two close pairs become the root's two children", () => {
        const nodes = leavesAlongX([0, 1, 100, 101]);
        const root = rootOver(nodes);
        const sides = [nodes.left[root], nodes.right[root]].map(child => leavesUnder(nodes, child, []).sort((a, b) => a - b));
        expect(sides.sort((a, b) => a[0] - b[0])).toEqual([[0, 1], [2, 3]]);
    });

    test("every leaf appears exactly once under the root, parents after their children", () => {
        const xs = Array.from({length: LINE_ITEMS}, (_, i) => (i * SCRAMBLE_STRIDE) % LINE_ITEMS);
        const nodes = leavesAlongX(xs);
        const root = rootOver(nodes);
        expect(leavesUnder(nodes, root, []).sort((a, b) => a - b)).toEqual(Array.from(xs.keys()));
        expect(nodes.count).toBe(LINE_ITEMS * NODES_PER_LEAF - 1);
    });

    test("keeps every leaf when boxes have NaN coordinates", () => {
        const xs = [NaN, NaN, NaN, NaN, 2];
        const nodes = leavesAlongX(xs);
        expect(leavesUnder(nodes, rootOver(nodes), []).sort((a, b) => a - b)).toEqual(Array.from(xs.keys()));
    });
});
