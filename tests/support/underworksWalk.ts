import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {TileMap} from "../../src/engine/tileMaps";
import {UnderworksConfig} from "../../demo/underworks/generated/resources";
import {HeapPlaces} from "../../demo/underworks/scripts/jobs/heapPlaces";
import type {ScriptedInput} from "./demoFrameHashScripts";

export interface Spot {
    readonly x: number;
    readonly y: number;
}

const TILE_UNITS = 4;
const HALF = 0.5;
const LEAST_PUSH = 0.38;
const CLEARANCE_TILES = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const NEXT_TILES = CLEARANCE_TILES.slice(1, 5);
const AT_WAYPOINT_UNITS = 1.5;

export function keysTowards(push: Spot): readonly Key[] {
    return [push.x > LEAST_PUSH && Key.D, push.x < -LEAST_PUSH && Key.A, push.y > LEAST_PUSH && Key.S, push.y < -LEAST_PUSH && Key.W].filter(key => key !== false);
}

function openTilesOf(world: World): (column: number, row: number) => boolean {
    const maps = new EntityQuery(world, [TileMap]), map = maps.tryGetSingleton({map: TileMap})!.map as TileMap;
    maps.dispose();
    return (column, row) => map.tileIn(column, row)?.solid === false;
}

export function wayBetween(world: World, from: Spot, to: Spot): readonly Spot[] {
    const isOpen = openTilesOf(world), heaps = world.resources.getOrCreate(HeapPlaces).all, {bodyRadiusUnits} = world.resources.get(UnderworksConfig).walk;
    const isClearOfHeaps = (column: number, row: number): boolean => heaps.every(({x, y, coreUnits}) => Math.hypot((column + HALF) * TILE_UNITS - x, (row + HALF) * TILE_UNITS - y) > coreUnits + bodyRadiusUnits + AT_WAYPOINT_UNITS);
    const hasRoom = (column: number, row: number): boolean => isClearOfHeaps(column, row) && CLEARANCE_TILES.every(([right, down]) => isOpen(column + right, row + down)), keyOf = (column: number, row: number): string => `${column},${row}`;
    const goal = [Math.floor(from.x / TILE_UNITS), Math.floor(from.y / TILE_UNITS)] as const, start = [Math.floor(to.x / TILE_UNITS), Math.floor(to.y / TILE_UNITS)] as const;
    const next = new Map<string, readonly [number, number] | undefined>([[keyOf(...start), undefined]]), waiting: (readonly [number, number])[] = [start];
    for (const tile of waiting) {
        if (tile[0] === goal[0] && tile[1] === goal[1]) break;
        for (const [right, down] of NEXT_TILES) {
            const beside = [tile[0] + right, tile[1] + down] as const, isEnd = beside[0] === goal[0] && beside[1] === goal[1];
            if (next.has(keyOf(...beside)) || !(isEnd || hasRoom(...beside))) continue;
            next.set(keyOf(...beside), tile);
            waiting.push(beside);
        }
    }
    const way: Spot[] = [];
    for (let tile = next.get(keyOf(...goal)); tile !== undefined; tile = next.get(keyOf(...tile))) way.push({x: (tile[0] + HALF) * TILE_UNITS, y: (tile[1] + HALF) * TILE_UNITS});
    if (way.length === 0) throw new Error(`there is no way from ${from.x}, ${from.y} to ${to.x}, ${to.y}`);
    return [...way.slice(0, -1), to];
}

export class ScriptedWalk {
    private _next = 0;

    public constructor(private readonly _way: readonly Spot[]) {
    }

    public step(at: Spot, keys: ScriptedInput): boolean {
        while (this._next < this._way.length && Math.hypot(this._way[this._next].x - at.x, this._way[this._next].y - at.y) < AT_WAYPOINT_UNITS) this._next++;
        const goal = this._way[this._next];
        if (goal === undefined) {
            keys.hold([]);
            return true;
        }
        const distance = Math.hypot(goal.x - at.x, goal.y - at.y);
        keys.hold(keysTowards({x: (goal.x - at.x) / distance, y: (goal.y - at.y) / distance}));
        return false;
    }
}
