import {MAX_MANIFOLD_POINTS, NO_MANIFOLD} from "./contactManifolds";
import type {ContactManifolds} from "./contactManifolds";

export const FLAT_Z = 0;

const COINCIDENT_DISTANCE_UNITS = 1e-6;
const NOT_FOUND = -1;
const NO_AREA = 0;
const COUNTER_CLOCKWISE = 1, CLOCKWISE = -1;
const DEEPEST = 0, FARTHEST = 1, WIDEST = 2, OUTERMOST = 3;
const LINE_POINTS = 2, TRIANGLE_POINTS = 3;

export class ContactCandidates {
    public count = 0;
    public readonly x: Float64Array;
    public readonly y: Float64Array;
    public readonly z: Float64Array;
    public readonly depth: Float64Array;
    public readonly feature: Int32Array;
    private readonly chosen = new Int32Array(MAX_MANIFOLD_POINTS);

    public constructor(capacity: number) {
        this.x = new Float64Array(capacity);
        this.y = new Float64Array(capacity);
        this.z = new Float64Array(capacity);
        this.depth = new Float64Array(capacity);
        this.feature = new Int32Array(capacity);
    }

    public clear(): void {
        this.count = 0;
    }

    public add(x: number, y: number, z: number, depth: number, feature: number): void {
        const k = this.count++;
        this.x[k] = x;
        this.y[k] = y;
        this.z[k] = z;
        this.depth[k] = depth;
        this.feature[k] = feature;
    }

    public mergeCoincident(): void {
        let kept = 0;
        for (let k = 0; k < this.count; k++) {
            const match = this.coincidentAmongFirst(k, kept);
            if (match === NOT_FOUND) this.copy(k, kept++);
            else if (this.depth[k] > this.depth[match]) this.copy(k, match);
        }
        this.count = kept;
    }

    public writeInto(out: ContactManifolds, nx: number, ny: number, nz: number): number {
        const chosenCount = this.choosePoints(nx, ny, nz);
        if (chosenCount === 0) return NO_MANIFOLD;
        const manifold = out.openManifold(nx, ny, nz);
        for (let k = 0; k < chosenCount; k++) {
            if (this.featureChosenBefore(k)) continue;
            const point = this.chosen[k];
            out.addPoint(this.x[point], this.y[point], this.z[point], this.depth[point], this.feature[point]);
        }
        return manifold;
    }

    private coincidentAmongFirst(k: number, kept: number): number {
        const x = this.x[k], y = this.y[k], z = this.z[k];
        for (let j = 0; j < kept; j++) {
            const dx = this.x[j] - x, dy = this.y[j] - y, dz = this.z[j] - z;
            if (dx * dx + dy * dy + dz * dz <= COINCIDENT_DISTANCE_UNITS * COINCIDENT_DISTANCE_UNITS) return j;
        }
        return NOT_FOUND;
    }

    private copy(from: number, to: number): void {
        if (from === to) return;
        this.x[to] = this.x[from];
        this.y[to] = this.y[from];
        this.z[to] = this.z[from];
        this.depth[to] = this.depth[from];
        this.feature[to] = this.feature[from];
    }

    private featureChosenBefore(k: number): boolean {
        const feature = this.feature[this.chosen[k]];
        for (let j = 0; j < k; j++) if (this.feature[this.chosen[j]] === feature) return true;
        return false;
    }

    private choosePoints(nx: number, ny: number, nz: number): number {
        const count = this.count, chosen = this.chosen;
        if (count <= MAX_MANIFOLD_POINTS) {
            for (let k = 0; k < count; k++) chosen[k] = k;
            return count;
        }
        const deepest = this.deepest();
        const farthest = this.farthestFrom(deepest);
        chosen[DEEPEST] = deepest;
        chosen[FARTHEST] = farthest;
        const widest = this.widestWith(deepest, farthest, nx, ny, nz);
        if (widest === NOT_FOUND) return LINE_POINTS;
        chosen[WIDEST] = widest;
        const winding = this.signedArea(deepest, farthest, widest, nx, ny, nz) > NO_AREA ? COUNTER_CLOCKWISE : CLOCKWISE;
        const outermost = this.outermostBeyond(deepest, farthest, widest, winding, nx, ny, nz);
        if (outermost === NOT_FOUND) return TRIANGLE_POINTS;
        chosen[OUTERMOST] = outermost;
        return MAX_MANIFOLD_POINTS;
    }

    private deepest(): number {
        let best = 0;
        for (let k = 1; k < this.count; k++) if (this.depth[k] > this.depth[best]) best = k;
        return best;
    }

    private farthestFrom(from: number): number {
        const x = this.x[from], y = this.y[from], z = this.z[from];
        let best = NOT_FOUND, bestDistance = -Infinity;
        for (let k = 0; k < this.count; k++) {
            if (k === from) continue;
            const dx = this.x[k] - x, dy = this.y[k] - y, dz = this.z[k] - z;
            const distance = dx * dx + dy * dy + dz * dz;
            if (distance > bestDistance) {
                bestDistance = distance;
                best = k;
            }
        }
        return best;
    }

    private widestWith(first: number, second: number, nx: number, ny: number, nz: number): number {
        let best = NOT_FOUND, bestArea = NO_AREA;
        for (let k = 0; k < this.count; k++) {
            if (k === first || k === second) continue;
            const area = Math.abs(this.signedArea(first, second, k, nx, ny, nz));
            if (area > bestArea) {
                bestArea = area;
                best = k;
            }
        }
        return best;
    }

    private outermostBeyond(first: number, second: number, third: number, winding: number, nx: number, ny: number, nz: number): number {
        let best = NOT_FOUND, bestArea = NO_AREA;
        for (let k = 0; k < this.count; k++) {
            if (k === first || k === second || k === third) continue;
            const beyondFirstEdge = -winding * this.signedArea(first, second, k, nx, ny, nz);
            const beyondSecondEdge = -winding * this.signedArea(second, third, k, nx, ny, nz);
            const beyondThirdEdge = -winding * this.signedArea(third, first, k, nx, ny, nz);
            const area = Math.max(beyondFirstEdge, beyondSecondEdge, beyondThirdEdge);
            if (area > bestArea) {
                bestArea = area;
                best = k;
            }
        }
        return best;
    }

    private signedArea(p: number, q: number, r: number, nx: number, ny: number, nz: number): number {
        const px = this.x[p], py = this.y[p], pz = this.z[p];
        const ux = this.x[q] - px, uy = this.y[q] - py, uz = this.z[q] - pz;
        const vx = this.x[r] - px, vy = this.y[r] - py, vz = this.z[r] - pz;
        return (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    }
}
