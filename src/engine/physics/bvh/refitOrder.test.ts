import {describe, expect, test} from "../../testing/harness";
import {AABB_STRIDE} from "../../datatypes/aabb";
import {writeAabb} from "../shapes/aabb";
import {BvhNodes} from "./bvhNodes";
import {insertLeaf} from "./leafEdits";
import {NO_ROOT} from "./plocBuilder";
import {RefitOrder} from "./refitOrder";

const NODE_CAPACITY = 4;
const LEAVES = 40;
const SCRAMBLE_STRIDE = 13;
const TWO_LEAVES = 2;

function insertedTree(): {nodes: BvhNodes, root: number, bounds: Float64Array} {
    const nodes = new BvhNodes(), bounds = new Float64Array(LEAVES * AABB_STRIDE);
    for (let i = 0; i < LEAVES; i++) {
        const x = (i * SCRAMBLE_STRIDE) % LEAVES;
        writeAabb(bounds, i * AABB_STRIDE, x, 0, 0, x + 1, 1, 1);
    }
    nodes.reset(NODE_CAPACITY);
    let root = NO_ROOT;
    for (let i = 0; i < LEAVES; i++) root = insertLeaf(nodes, root, nodes.addLeaf(i, bounds));
    return {nodes, root, bounds};
}

describe("RefitOrder", () => {
    test("the creation order lists every node by index, leaves first", () => {
        const order = new RefitOrder();
        order.writeCreationOrder(3, 5);
        expect(Array.from(order.nodes.subarray(0, order.nodeCount))).toEqual([0, 1, 2, 3, 4]);
        expect(order.leafCount).toBe(3);
    });

    test("the tree order lists every node once, leaves first, children before parents", () => {
        const {nodes, root} = insertedTree(), order = new RefitOrder();
        order.writeTreeOrder(nodes, root, LEAVES);
        const listed = Array.from(order.nodes.subarray(0, order.nodeCount));
        expect(listed.length).toBe(nodes.liveCount);
        expect(new Set(listed).size).toBe(listed.length);
        expect(listed.slice(0, LEAVES).every(node => nodes.isLeaf(node))).toBe(true);
        const position = new Map(listed.map((node, k) => [node, k]));
        const late = listed.filter(node => !nodes.isLeaf(node) && (position.get(nodes.left[node])! > position.get(node)! || position.get(nodes.right[node])! > position.get(node)!));
        expect(late).toEqual([]);
        expect(listed[listed.length - 1]).toBe(root);
    });

    test("a refit through the tree order brings moved leaves into the root and sums the created areas", () => {
        const {nodes, root, bounds} = insertedTree(), order = new RefitOrder();
        order.writeTreeOrder(nodes, root, LEAVES);
        writeAabb(bounds, 0, -50, 0, 0, -49, 1, 1);
        const refitted = order.refittedInternalArea(nodes, bounds);
        expect(nodes.bounds[root * AABB_STRIDE]).toBe(-50);
        expect(refitted).toBeGreaterThan(order.builtInternalArea(nodes));
    });

    test("a refit in creation order and one through the listed nodes give the same boxes and area", () => {
        const nodes = new BvhNodes(), bounds = new Float64Array(TWO_LEAVES * AABB_STRIDE), order = new RefitOrder();
        writeAabb(bounds, 0, 0, 0, 0, 1, 1, 1);
        writeAabb(bounds, AABB_STRIDE, 2, 0, 0, 3, 1, 1);
        nodes.reset(NODE_CAPACITY);
        const root = nodes.addParent(nodes.addLeaf(0, bounds), nodes.addLeaf(1, bounds));
        order.writeCreationOrder(TWO_LEAVES, root + 1);
        expect(order.isCreationOrder).toBe(true);
        writeAabb(bounds, AABB_STRIDE, 7, 0, 0, 8, 1, 1);
        const inCreationOrder = order.refittedInternalArea(nodes, bounds);
        order.writeTreeOrder(nodes, root, TWO_LEAVES);
        expect(order.isCreationOrder).toBe(false);
        expect(order.refittedInternalArea(nodes, bounds)).toBe(inCreationOrder);
        expect(Array.from(nodes.bounds.subarray(root * AABB_STRIDE, (root + 1) * AABB_STRIDE))).toEqual([0, 0, 0, 8, 1, 1]);
    });

    test("an empty tree lists nothing", () => {
        const order = new RefitOrder();
        order.writeTreeOrder(new BvhNodes(), NO_ROOT, 0);
        expect(order.nodeCount).toBe(0);
        expect(order.builtInternalArea(new BvhNodes())).toBe(0);
    });
});
