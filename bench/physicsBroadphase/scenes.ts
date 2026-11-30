import type {ColliderSet} from "./colliderSet";
import type {Random} from "./random";
import {between} from "./random";

export const TICK_SECONDS = 1 / 60;
export const RANDOM_QUERY_COUNT = 1_000;
export const RANDOM_QUERY_RADIUS_UNITS = 2;

export interface SwarmQueries {
    readonly firstBullet: number;
    readonly bulletCount: number;
    readonly ship: number;
    readonly bulletRadiusUnits: number;
    readonly shipRadiusUnits: number;
    readonly bombRadiusUnits: number;
}

export interface QueryPoints {
    readonly x: Float64Array;
    readonly y: Float64Array;
    readonly z: Float64Array;
}

export interface Scene {
    readonly set: ColliderSet;
    readonly swarmQueriesOrNull: SwarmQueries | null;
    readonly queries: QueryPoints;

    step(): void;
}

export interface ArenaSize {
    readonly widthUnits: number;
    readonly heightUnits: number;
}

export interface SceneSpec {
    readonly name: string;
    readonly fullItemCount: number;
    readonly enemyGridArenaOrNull: ArenaSize | null;

    create(scale: number): Scene;
}

export function uniformQueryPoints(random: Random, halfX: number, halfY: number, halfZ: number): QueryPoints {
    const x = new Float64Array(RANDOM_QUERY_COUNT), y = new Float64Array(RANDOM_QUERY_COUNT), z = new Float64Array(RANDOM_QUERY_COUNT);
    for (let q = 0; q < RANDOM_QUERY_COUNT; q++) {
        x[q] = between(random, -halfX, halfX);
        y[q] = between(random, -halfY, halfY);
        z[q] = between(random, -halfZ, halfZ);
    }
    return {x, y, z};
}
