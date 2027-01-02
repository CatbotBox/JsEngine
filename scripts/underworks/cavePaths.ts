import {CAVE_TILES} from "./caveGrid";
import type {TileSpot} from "./caveGrid";

const NEXT_TILES: readonly TileSpot[] = [{x: 1, y: 0}, {x: -1, y: 0}, {x: 0, y: 1}, {x: 0, y: -1}];
const BUCKETS = 1024;
const STEPS_PER_COST = 16;
const UNSEEN = Infinity;
const NOWHERE = -1;

export type TileCost = (x: number, y: number) => number;

export function cheapestPath(from: TileSpot, to: TileSpot, costOf: TileCost): TileSpot[] {
    const indexOf = ({x, y}: TileSpot): number => y * CAVE_TILES + x;
    const costs = new Float64Array(CAVE_TILES * CAVE_TILES).fill(UNSEEN), cameFrom = new Int32Array(CAVE_TILES * CAVE_TILES).fill(NOWHERE);
    const buckets: TileSpot[][] = Array.from({length: BUCKETS}, () => []);
    let waiting = 1;
    costs[indexOf(from)] = 0;
    buckets[0].push(from);
    for (let level = 0; waiting > 0; level++) {
        const bucket = buckets[level % BUCKETS];
        for (let spot = bucket.pop(); spot !== undefined; spot = bucket.pop()) {
            waiting--;
            const index = indexOf(spot);
            if (Math.floor(costs[index] * STEPS_PER_COST) < level) continue;
            if (index === indexOf(to)) return pathTo(index, cameFrom);
            for (const {x, y} of NEXT_TILES) {
                const next = {x: spot.x + x, y: spot.y + y};
                if (next.x < 0 || next.y < 0 || next.x >= CAVE_TILES || next.y >= CAVE_TILES) continue;
                const cost = costs[index] + costOf(next.x, next.y), nextIndex = indexOf(next);
                if (cost >= costs[nextIndex]) continue;
                costs[nextIndex] = cost;
                cameFrom[nextIndex] = index;
                buckets[Math.floor(cost * STEPS_PER_COST) % BUCKETS].push(next);
                waiting++;
            }
        }
    }
    throw new Error(`no way leads from ${from.x}, ${from.y} to ${to.x}, ${to.y}`);
}

function pathTo(end: number, cameFrom: Int32Array): TileSpot[] {
    const path: TileSpot[] = [];
    for (let index = end; index !== NOWHERE; index = cameFrom[index]) path.push({x: index % CAVE_TILES, y: Math.floor(index / CAVE_TILES)});
    return path.reverse();
}
