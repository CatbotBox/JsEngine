import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb} from "../shapes/aabb";
import {BvhNodes} from "./bvhNodes";
import {bestSiblingFor} from "./siblingSearch";

const NODE_CAPACITY = 16;

function nodesOver(spans: readonly (readonly [number, number])[]): {nodes: BvhNodes, leaves: number[]} {
    const bounds = new Float64Array(spans.length * AABB_STRIDE), nodes = new BvhNodes();
    spans.forEach(([minX, maxX], i) => writeAabb(bounds, i * AABB_STRIDE, minX, 0, 0, maxX, 1, 1));
    nodes.reset(NODE_CAPACITY);
    return {nodes, leaves: spans.map((_, i) => nodes.addLeaf(i, bounds))};
}

describe("bestSiblingFor", () => {
    test("a lone root leaf is the only choice", () => {
        const {nodes, leaves: [root, leaf]} = nodesOver([[0, 1], [5, 6]]);
        expect(bestSiblingFor(nodes, root, leaf)).toBe(root);
    });

    test("a new leaf pairs with the nearest leaf of the cluster it lands in", () => {
        const {nodes, leaves: [a, b, c, d, leaf]} = nodesOver([[0, 1], [2, 3], [100, 101], [102, 103], [3.5, 4]]);
        const root = nodes.addParent(nodes.addParent(a, b), nodes.addParent(c, d));
        expect(bestSiblingFor(nodes, root, leaf)).toBe(b);
    });

    test("a leaf far outside the tree gets a new parent above the root", () => {
        const {nodes, leaves: [a, b, c, d, leaf]} = nodesOver([[0, 1], [2, 3], [10, 11], [12, 13], [1000, 1001]]);
        const root = nodes.addParent(nodes.addParent(a, b), nodes.addParent(c, d));
        expect(bestSiblingFor(nodes, root, leaf)).toBe(root);
    });

    test("when both subtrees already contain the leaf, the one whose centre is nearer is searched", () => {
        const {nodes, leaves: [a, b, c, d, leaf]} = nodesOver([[4, 5], [5.5, 6.5], [0, 1], [11, 12], [5, 5.3]]);
        const root = nodes.addParent(nodes.addParent(a, b), nodes.addParent(c, d));
        expect(bestSiblingFor(nodes, root, leaf)).toBe(a);
    });
});
