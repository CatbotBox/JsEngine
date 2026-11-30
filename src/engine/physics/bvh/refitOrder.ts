import type {BvhNodes} from "./bvhNodes";
import {NO_ROOT} from "./plocBuilder";

const INITIAL_CAPACITY = 1024;
const NODES_PER_LEAF = 2;

export class RefitOrder {
    public nodes = new Int32Array(INITIAL_CAPACITY);
    public leafCount = 0;
    public nodeCount = 0;
    public isCreationOrder = true;
    private stack = new Int32Array(INITIAL_CAPACITY);

    public writeCreationOrder(leafCount: number, nodeCount: number): void {
        this.ensureCapacity(nodeCount);
        const nodes = this.nodes;
        for (let k = 0; k < nodeCount; k++) nodes[k] = k;
        this.leafCount = leafCount;
        this.nodeCount = nodeCount;
        this.isCreationOrder = true;
    }

    public writeTreeOrder(tree: BvhNodes, root: number, leafCount: number): void {
        const nodeCount = root === NO_ROOT ? 0 : leafCount * NODES_PER_LEAF - 1;
        this.ensureCapacity(nodeCount);
        const nodes = this.nodes, stack = this.stack, left = tree.left, right = tree.right;
        let leafEnd = 0, internalStart = nodeCount, top = 0;
        if (root !== NO_ROOT) stack[top++] = root;
        while (top > 0) {
            const node = stack[--top];
            if (tree.isLeaf(node)) {
                nodes[leafEnd++] = node;
                continue;
            }
            nodes[--internalStart] = node;
            stack[top++] = right[node];
            stack[top++] = left[node];
        }
        this.leafCount = leafCount;
        this.nodeCount = nodeCount;
        this.isCreationOrder = false;
    }

    public refittedInternalArea(tree: BvhNodes, itemBounds: Float64Array): number {
        if (this.isCreationOrder) return tree.refittedInternalAreaInCreationOrder(itemBounds, this.leafCount, this.nodeCount);
        return tree.refittedInternalArea(itemBounds, this.nodes, this.leafCount, this.nodeCount);
    }

    public builtInternalArea(tree: BvhNodes): number {
        const nodes = this.nodes, builtArea = tree.builtArea;
        let sum = 0;
        for (let k = this.leafCount; k < this.nodeCount; k++) sum += builtArea[nodes[k]];
        return sum;
    }

    private ensureCapacity(nodeCount: number): void {
        if (nodeCount <= this.nodes.length) return;
        this.nodes = new Int32Array(nodeCount);
        this.stack = new Int32Array(nodeCount);
    }
}
