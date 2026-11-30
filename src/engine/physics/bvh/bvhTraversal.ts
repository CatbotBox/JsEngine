import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import {aabbOverlapsAabb} from "../shapes/aabb";
import type {BvhNodes} from "./bvhNodes";
import type {PairList} from "./pairList";

const INITIAL_STACK_CAPACITY = 256;
const STACK_GROWTH_FACTOR = 2;
const PAIR_PUSHES_PER_POP = 6;
const NODE_PUSHES_PER_POP = 2;

export class BvhTraversal {
    private stack: Int32Array = new Int32Array(INITIAL_STACK_CAPACITY);

    public candidatePairsInto(nodes: BvhNodes, root: number, out: PairList): void {
        const bounds = nodes.bounds, left = nodes.left, right = nodes.right, item = nodes.item;
        let stack = this.stack, top = 0;
        stack[top++] = root;
        stack[top++] = root;
        while (top > 0) {
            const b = stack[--top], a = stack[--top];
            if (top + PAIR_PUSHES_PER_POP > stack.length) stack = this.grownStack();
            if (a === b) {
                if (nodes.isLeaf(a)) continue;
                const l = left[a], r = right[a];
                stack[top++] = l;
                stack[top++] = r;
                stack[top++] = r;
                stack[top++] = r;
                stack[top++] = l;
                stack[top++] = l;
                continue;
            }
            if (!aabbOverlapsAabb(bounds, a * AABB_STRIDE, bounds, b * AABB_STRIDE)) continue;
            const aIsLeaf = nodes.isLeaf(a), bIsLeaf = nodes.isLeaf(b);
            if (aIsLeaf && bIsLeaf) {
                out.pushOrdered(item[a], item[b]);
                continue;
            }
            if (aIsLeaf || (!bIsLeaf && nodes.area[b] > nodes.area[a])) {
                stack[top++] = a;
                stack[top++] = left[b];
                stack[top++] = a;
                stack[top++] = right[b];
            } else {
                stack[top++] = left[a];
                stack[top++] = b;
                stack[top++] = right[a];
                stack[top++] = b;
            }
        }
    }

    public candidatesInAabb(nodes: BvhNodes, root: number, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, out: Int32Array): number {
        const bounds = nodes.bounds;
        let stack = this.stack, top = 0, found = 0;
        stack[top++] = root;
        while (top > 0) {
            const node = stack[--top], o = node * AABB_STRIDE;
            if (bounds[o + AABB_MIN_X] > maxX || bounds[o + AABB_MAX_X] < minX
                || bounds[o + AABB_MIN_Y] > maxY || bounds[o + AABB_MAX_Y] < minY
                || bounds[o + AABB_MIN_Z] > maxZ || bounds[o + AABB_MAX_Z] < minZ) continue;
            if (nodes.isLeaf(node)) {
                out[found++] = nodes.item[node];
                continue;
            }
            if (top + NODE_PUSHES_PER_POP > stack.length) stack = this.grownStack();
            stack[top++] = nodes.right[node];
            stack[top++] = nodes.left[node];
        }
        return found;
    }

    private grownStack(): Int32Array {
        const grown = new Int32Array(this.stack.length * STACK_GROWTH_FACTOR);
        grown.set(this.stack);
        this.stack = grown;
        return grown;
    }
}
