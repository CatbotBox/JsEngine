import type {CellLayer} from "./cellLayer";

export const BLOCKED = 0;
export const LOWEST_WALK_COST = 1;

export interface PathGround {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly highestWalkCost: number;
    readonly solids: readonly CellLayer[];
    walkCostAt(x: number, y: number): number;
}
