import type {TileMap} from "./tileMap";
import {EMPTY_LETTER, FARTHEST_TILE, isInWorld} from "./tilePiece";
import type {TileSpan} from "./tileSpans";

export const MOST_TILES_PER_STROKE = 2048 * 2048;

const NOTHING_REPLACED: readonly ReplacedRun[] = [];

export interface TileRun extends TileSpan {
    readonly letter: string;
    readonly over?: string;
}

export interface ReplacedRun extends TileRun {
    readonly over: string;
}

export interface PaintedTiles {
    readonly replaced: readonly ReplacedRun[];
    readonly isRefused: boolean;
}

function paintRun(map: TileMap, {column, row, length, letter, over}: TileRun, replaced: ReplacedRun[]): void {
    const end = Math.min(column + length, FARTHEST_TILE), first = replaced.length;
    let run: {column: number, row: number, length: number, letter: string, over: string} | undefined;
    for (let at = Math.max(column, -FARTHEST_TILE); at < end && isInWorld(at, row); at++) {
        const before = map.letterIn(at, row);
        if (before === letter || (over !== undefined && before !== over)) run = undefined;
        else if (run?.over === before) run.length++;
        else replaced.push(run = {column: at, row, length: 1, letter, over: before});
    }
    for (let index = first; index < replaced.length; index++) map.putRun(replaced[index].column, row, replaced[index].length, letter);
}

export function paintTiles(map: TileMap, runs: readonly TileRun[], mostReplaced = Infinity): PaintedTiles {
    const replaced: ReplacedRun[] = [];
    for (const run of runs) {
        paintRun(map, run, replaced);
        if (replaced.length <= mostReplaced) continue;
        for (const before of tilesPutBack(replaced)) paintRun(map, before, []);
        return {replaced: NOTHING_REPLACED, isRefused: true};
    }
    return {replaced, isRefused: false};
}

export function tilesPutBack(replaced: readonly ReplacedRun[]): ReplacedRun[] {
    return replaced.map(run => ({...run, letter: run.over, over: run.letter})).reverse();
}

export function paintedTileCount(runs: readonly TileRun[]): number {
    return runs.reduce((count, {length, letter}) => letter === EMPTY_LETTER ? count : count + length, 0);
}
