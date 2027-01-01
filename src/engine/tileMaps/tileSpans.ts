import {NO_CELL} from "./tileMap";
import type {TileMap} from "./tileMap";

export interface TilePlace {
    readonly column: number;
    readonly row: number;
}

export interface TileSpan extends TilePlace {
    readonly length: number;
}

export interface ConnectedTiles {
    readonly letter: string;
    readonly spans: readonly TileSpan[];
}

const ONE_TILE = 1;

export function tilesOnLine(from: TilePlace, to: TilePlace): TileSpan[] {
    const spans: {column: number, readonly row: number, length: number}[] = [];
    const steps = Math.max(Math.abs(to.column - from.column), Math.abs(to.row - from.row));
    for (let step = 0; step <= steps; step++) {
        const share = steps === 0 ? 0 : step / steps, last = spans[spans.length - 1];
        const column = Math.round(from.column + (to.column - from.column) * share), row = Math.round(from.row + (to.row - from.row) * share);
        if (last?.row !== row) spans.push({column, row, length: ONE_TILE});
        else {
            last.column = Math.min(last.column, column);
            last.length++;
        }
    }
    return spans;
}

export function tilesInRectangle(corner: TilePlace, opposite: TilePlace): TileSpan[] {
    const column = Math.min(corner.column, opposite.column), top = Math.min(corner.row, opposite.row);
    const length = Math.abs(corner.column - opposite.column) + ONE_TILE;
    return Array.from({length: Math.abs(corner.row - opposite.row) + ONE_TILE}, (_, index) => ({column, row: top + index, length}));
}

export function connectedTiles(map: TileMap, {column, row}: TilePlace): TileSpan[] {
    const start = map.cellIn(column, row);
    if (start === NO_CELL) return [];
    const {columns, rowCount} = map, letter = map.letterAt(start), reached = new Uint8Array(columns * rowCount), spans: TileSpan[] = [], open = [start];
    const isOpen = (cell: number): boolean => reached[cell] === 0 && map.letterAt(cell) === letter;
    for (let cell = open.pop(); cell !== undefined; cell = open.pop()) {
        if (!isOpen(cell)) continue;
        const y = Math.floor(cell / columns), rowStart = y * columns, rowEnd = rowStart + columns;
        let first = cell, end = cell + 1;
        while (first > rowStart && isOpen(first - 1)) first--;
        while (end < rowEnd && isOpen(end)) end++;
        reached.fill(1, first, end);
        spans.push({column: map.firstColumn + first - rowStart, row: map.firstRow + y, length: end - first});
        for (const beside of [-columns, columns]) {
            for (let next = first + beside; next < end + beside; next++) if (next >= 0 && next < reached.length && isOpen(next) && (next === first + beside || !isOpen(next - 1))) open.push(next);
        }
    }
    return spans;
}
