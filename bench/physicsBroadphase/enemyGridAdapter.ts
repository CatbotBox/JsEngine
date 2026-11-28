import type {PairList} from "../../src/engine/physics/bvh/pairList";
import type {Broadphase} from "./broadphase";
import {ColliderSet} from "./colliderSet";
import {EnemyGrid} from "./enemyGrid";

const BROADPHASE_MARGIN_UNITS = 8;
const BROADPHASE_CELL_SIZE_UNITS = 4;
const HALF = 0.5;
const FULL_BUILD = true;

export class EnemyGridAdapter implements Broadphase {
    public readonly name = "EnemyGrid";
    private readonly grid = new EnemyGrid();
    private readonly halfWidthUnits: number;
    private readonly halfHeightUnits: number;
    private set = new ColliderSet();

    public constructor(arenaWidthUnits: number, arenaHeightUnits: number) {
        this.halfWidthUnits = arenaWidthUnits * HALF + BROADPHASE_MARGIN_UNITS;
        this.halfHeightUnits = arenaHeightUnits * HALF + BROADPHASE_MARGIN_UNITS;
    }

    public prepare(): void {
    }

    public build(set: ColliderSet): void {
        const grid = this.grid, count = set.count;
        this.set = set;
        const halfWidth = this.halfWidthUnits, halfHeight = this.halfHeightUnits;
        grid.begin(-halfWidth, -halfHeight, halfWidth / HALF, halfHeight / HALF, BROADPHASE_CELL_SIZE_UNITS, count);
        for (let i = 0; i < count; i++) grid.add(set.x[i], set.y[i], set.radius[i]);
        grid.finish();
    }

    public lastBuildWasFull(): boolean {
        return FULL_BUILD;
    }

    public pairs(out: PairList): number {
        out.clear();
        const grid = this.grid, set = this.set;
        for (let a = 0; a < set.count; a++) {
            const touching = grid.gatherTouching(set.x[a], set.y[a], set.radius[a]);
            const candidates = grid.candidates;
            for (let k = 0; k < touching; k++) {
                const b = candidates[k];
                if (b > a) out.push(a, b);
            }
        }
        return out.pairCount;
    }

    public overlapSphere(x: number, y: number, z: number, radius: number, hits: Int32Array): number {
        const touching = this.grid.gatherTouching(x, y, radius);
        const candidates = this.grid.candidates;
        for (let k = 0; k < touching; k++) hits[k] = candidates[k];
        return touching;
    }
}
