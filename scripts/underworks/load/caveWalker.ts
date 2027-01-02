import type {Random} from "../../../src/engine/math";
import type {TileMap} from "../../../src/engine/tileMaps";
import type {LoadWalker} from "../../networkLoad/loadGame";
import type {Spot} from "../../networkLoad/loadScenario";
import type {WalkDirection} from "../../networkLoad/walker";

const NEXT_TILES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const SHORTEST_WALK_TILES = 4;
const LONGEST_STROLL_TILES = 30;
const LONGEST_FAR_WALK_TILES = 220;
const FAR_WALK_CHANCE = 0.25;
const REST_CHANCE = 0.4;
const SHORTEST_REST_SECONDS = 0.5;
const LONGEST_REST_SECONDS = 5;
const ARRIVED_TILES = 0.3;
const LONGEST_SECONDS_FOR_A_TILE = 1.5;
const MIDDLE = 0.5;
const STANDING: WalkDirection = {x: 0, y: 0};
const NO_GOAL: readonly Spot[] = [];

export class CaveMap {
    public readonly openTiles: readonly Spot[];
    private readonly _columns: number;
    private readonly _isOpen: readonly boolean[];

    public constructor(private readonly _map: TileMap) {
        const {columns, rows} = _map.extent;
        this._columns = columns;
        this._isOpen = Array.from({length: columns * rows}, (_, index) => _map.tileIn(index % columns, Math.floor(index / columns))?.solid === false);
        this.openTiles = this._isOpen.flatMap((isOpen, index) => isOpen ? [this.tileOf(index)] : []);
    }

    public middleOf({x, y}: Spot): Spot {
        return {x: (x + MIDDLE) * this.tileUnits, y: (y + MIDDLE) * this.tileUnits};
    }

    public get tileUnits(): number {
        return this._map.tileSet!.tileWidthUnits;
    }

    public wayFrom(spot: Spot, tiles: number, random: Random): readonly Spot[] {
        const start = this.indexAt(spot), cameFrom = new Map<number, number>([[start, start]]);
        let edge = [start];
        for (let step = 0; step < tiles; step++) {
            const next: number[] = [];
            for (const index of edge) for (const [x, y] of NEXT_TILES) {
                const neighbour = index + x + y * this._columns;
                if (!this._isOpen[neighbour] || cameFrom.has(neighbour)) continue;
                cameFrom.set(neighbour, index);
                next.push(neighbour);
            }
            if (next.length === 0) break;
            edge = next;
        }
        const way: Spot[] = [];
        for (let index = edge[random.indexBelow(edge.length)]; index !== start; index = cameFrom.get(index)!) way.push(this.middleOf(this.tileOf(index)));
        return way.reverse();
    }

    private tileOf(index: number): Spot {
        return {x: index % this._columns, y: Math.floor(index / this._columns)};
    }

    private indexAt({x, y}: Spot): number {
        return Math.floor(y / this.tileUnits) * this._columns + Math.floor(x / this.tileUnits);
    }
}

export class CaveWalker implements LoadWalker {
    private _way: readonly Spot[] = NO_GOAL;
    private _next = 0;
    private _restSecondsLeft = 0;
    private _secondsToNext = 0;

    private readonly _walked: WalkDirection[] = [];

    public constructor(private readonly _cave: CaveMap, private readonly _random: Random, private readonly _unitsPerSecond: number) {
    }

    public step(seconds: number, seenSpotOrNone: Spot | undefined, unansweredTicks: number): WalkDirection {
        if (seenSpotOrNone === undefined) return STANDING;
        const walked = this._walked;
        walked.splice(0, walked.length - unansweredTicks);
        const spot = {x: seenSpotOrNone.x, y: seenSpotOrNone.y};
        for (const {x, y} of walked) {
            spot.x += x * this._unitsPerSecond * seconds;
            spot.y += y * this._unitsPerSecond * seconds;
        }
        const direction = this.towardsGoal(seconds, spot, seenSpotOrNone);
        walked.push(direction);
        return direction;
    }

    private towardsGoal(seconds: number, spot: Spot, seenSpot: Spot): WalkDirection {
        if (this._restSecondsLeft > 0) {
            this._restSecondsLeft -= seconds;
            return STANDING;
        }
        this._secondsToNext += seconds;
        const goal = this._way[this._next];
        if (goal === undefined || this._secondsToNext > LONGEST_SECONDS_FOR_A_TILE) {
            this.startNextWalk(seenSpot);
            return STANDING;
        }
        const x = goal.x - spot.x, y = goal.y - spot.y, distance = Math.hypot(x, y);
        if (distance > ARRIVED_TILES * this._cave.tileUnits) return {x: x / distance, y: y / distance};
        this._next++;
        this._secondsToNext = 0;
        return this._next < this._way.length ? this.towardsGoal(0, spot, seenSpot) : STANDING;
    }

    private startNextWalk(from: Spot): void {
        const random = this._random, farthest = random.next() < FAR_WALK_CHANCE ? LONGEST_FAR_WALK_TILES : LONGEST_STROLL_TILES;
        this._way = this._cave.wayFrom(from, Math.round(random.between(SHORTEST_WALK_TILES, farthest)), random);
        this._next = 0;
        this._secondsToNext = 0;
        if (random.next() < REST_CHANCE) this._restSecondsLeft = random.between(SHORTEST_REST_SECONDS, LONGEST_REST_SECONDS);
    }
}
