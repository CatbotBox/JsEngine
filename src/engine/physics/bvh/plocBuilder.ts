import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import type {BvhNodes} from "./bvhNodes";

const INITIAL_CAPACITY = 1024;
export const NO_ROOT = -1;

export class PlocBuilder {
    private clusters = new Int32Array(INITIAL_CAPACITY);
    private clusterBounds = new Float64Array(INITIAL_CAPACITY * AABB_STRIDE);
    private nearest = new Int32Array(INITIAL_CAPACITY);
    private nearestArea = new Float64Array(INITIAL_CAPACITY);

    public constructor(private readonly windowRadius: number) {
    }

    public rootOverLeaves(nodes: BvhNodes, leafCount: number): number {
        if (leafCount === 0) return NO_ROOT;
        this.ensureCapacity(leafCount);
        const clusters = this.clusters;
        for (let i = 0; i < leafCount; i++) clusters[i] = i;
        let count = leafCount;
        while (count > 1) {
            this.gatherClusterBounds(nodes, count);
            this.findNearest(count);
            count = this.mergeMutualNearest(nodes, count);
        }
        return clusters[0];
    }

    private gatherClusterBounds(nodes: BvhNodes, count: number): void {
        const clusters = this.clusters, from = nodes.bounds, to = this.clusterBounds;
        for (let i = 0; i < count; i++) {
            const source = clusters[i] * AABB_STRIDE, target = i * AABB_STRIDE;
            for (let k = 0; k < AABB_STRIDE; k++) to[target + k] = from[source + k];
        }
    }

    private findNearest(count: number): void {
        const bounds = this.clusterBounds, nearest = this.nearest, nearestArea = this.nearestArea;
        nearestArea.fill(Infinity, 0, count);
        for (let i = 0; i < count; i++) nearest[i] = i === count - 1 ? i - 1 : i + 1;
        for (let i = 0; i < count; i++) {
            const o = i * AABB_STRIDE, last = Math.min(i + this.windowRadius, count - 1);
            const minX = bounds[o + AABB_MIN_X], minY = bounds[o + AABB_MIN_Y], minZ = bounds[o + AABB_MIN_Z];
            const maxX = bounds[o + AABB_MAX_X], maxY = bounds[o + AABB_MAX_Y], maxZ = bounds[o + AABB_MAX_Z];
            let best = nearestArea[i], bestIndex = nearest[i];
            for (let j = i + 1; j <= last; j++) {
                const p = j * AABB_STRIDE;
                const lowX = bounds[p + AABB_MIN_X], lowY = bounds[p + AABB_MIN_Y], lowZ = bounds[p + AABB_MIN_Z];
                const highX = bounds[p + AABB_MAX_X], highY = bounds[p + AABB_MAX_Y], highZ = bounds[p + AABB_MAX_Z];
                const x = (highX > maxX ? highX : maxX) - (lowX < minX ? lowX : minX);
                const y = (highY > maxY ? highY : maxY) - (lowY < minY ? lowY : minY);
                const z = (highZ > maxZ ? highZ : maxZ) - (lowZ < minZ ? lowZ : minZ);
                const halfArea = x * y + y * z + z * x;
                if (halfArea < best) {
                    best = halfArea;
                    bestIndex = j;
                }
                if (halfArea < nearestArea[j]) {
                    nearestArea[j] = halfArea;
                    nearest[j] = i;
                }
            }
            nearestArea[i] = best;
            nearest[i] = bestIndex;
        }
    }

    private mergeMutualNearest(nodes: BvhNodes, count: number): number {
        const clusters = this.clusters, nearest = this.nearest;
        let kept = 0;
        for (let i = 0; i < count; i++) {
            const partner = nearest[i];
            if (nearest[partner] !== i) clusters[kept++] = clusters[i];
            else if (i < partner) clusters[kept++] = nodes.addParent(clusters[i], clusters[partner]);
        }
        return kept;
    }

    private ensureCapacity(count: number): void {
        if (count <= this.clusters.length) return;
        this.clusters = new Int32Array(count);
        this.clusterBounds = new Float64Array(count * AABB_STRIDE);
        this.nearest = new Int32Array(count);
        this.nearestArea = new Float64Array(count);
    }
}
