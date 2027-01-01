import {EMPTY_LETTER} from "./tileMap";
import type {TileMap} from "./tileMap";
import {isSameRectangle, rectangleAround, rectangleOfTiles, resizeTileMap, tileCountOf, tileRectangleOf} from "./tileRectangle";
import type {TileRectangle} from "./tileRectangle";
import type {TileSpan} from "./tileSpans";

export const MOST_TILES_GROWN_TO = 2048 * 2048;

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
    readonly sizeBefore?: TileRectangle;
    readonly reachedLimit: boolean;
    readonly isRefused: boolean;
}

export interface PaintLimits {
    readonly size?: TileRectangle;
    readonly mostReplaced?: number;
}

function mayGrow(size: TileRectangle, grown: TileRectangle): boolean {
    return tileCountOf(grown) <= Math.max(MOST_TILES_GROWN_TO, tileCountOf(size));
}

function paintRun(map: TileMap, {column, row, length, letter, over}: TileRun, replaced: ReplacedRun[]): void {
    const start = Math.max(column, map.firstColumn), end = Math.min(column + length, map.firstColumn + map.columns);
    if (row < map.firstRow || row >= map.firstRow + map.rowCount || end <= start) return;
    const first = map.cellIn(start, row), letters: {readonly cell: number, readonly letter: string}[] = [];
    let run: {column: number, row: number, length: number, letter: string, over: string} | undefined;
    for (let at = start; at < end; at++) {
        const cell = first + at - start, before = map.letterAt(cell);
        if (before === letter || (over !== undefined && before !== over)) {
            run = undefined;
            continue;
        }
        letters.push({cell, letter});
        if (run?.over === before) run.length++;
        else replaced.push(run = {column: at, row, length: 1, letter, over: before});
    }
    if (letters.length > 0) map.putLetters(letters);
}

export function paintTiles(map: TileMap, runs: readonly TileRun[], {size: sizeOrNone, mostReplaced = Infinity}: PaintLimits = {}): PaintedTiles {
    const sizeBefore = tileRectangleOf(map), replaced: ReplacedRun[] = [];
    let size = sizeBefore, reachedLimit = false;
    for (const {column, row, length, letter, over = EMPTY_LETTER} of runs) {
        if (letter === EMPTY_LETTER || over !== EMPTY_LETTER) continue;
        const grown = rectangleAround(size, {firstColumn: column, firstRow: row, columns: length, rows: 1});
        if (mayGrow(size, grown)) size = grown;
        else reachedLimit = true;
    }
    if (!isSameRectangle(size, sizeBefore)) resizeTileMap(map, size);
    for (const run of runs) {
        paintRun(map, run, replaced);
        if (replaced.length <= mostReplaced) continue;
        for (const before of tilesPutBack(replaced)) paintRun(map, before, []);
        if (!isSameRectangle(size, sizeBefore)) resizeTileMap(map, sizeBefore);
        return {replaced: NOTHING_REPLACED, reachedLimit, isRefused: true};
    }
    if (sizeOrNone !== undefined) {
        const fitted = rectangleAround(sizeOrNone, rectangleOfTiles(map));
        if (mayGrow(size, fitted) && !isSameRectangle(size, fitted)) resizeTileMap(map, size = fitted);
    }
    return {replaced, reachedLimit, isRefused: false, ...isSameRectangle(size, sizeBefore) ? {} : {sizeBefore}};
}

export function tilesPutBack(replaced: readonly ReplacedRun[]): ReplacedRun[] {
    return replaced.map(run => ({...run, letter: run.over, over: run.letter})).reverse();
}
