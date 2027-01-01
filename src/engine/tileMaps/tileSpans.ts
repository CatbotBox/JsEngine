import type {TileMap} from "./tileMap";
import {cellOf, columnOfCell, PIECE_TILES, pieceAlong, rowOfCell} from "./tilePiece";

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
    readonly isTooLarge: boolean;
}

const ONE_TILE = 1;
const NO_PIECE = -1;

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

class ReachedTiles {
    private readonly _pieces = new Map<number, Uint8Array>();
    private _key = NO_PIECE;
    private _latest: Uint8Array | undefined;

    public has(column: number, row: number): boolean {
        return this.pieceWith(column, row)?.[this.indexOf(column, row)] === 1;
    }

    public add(column: number, row: number): void {
        let piece = this.pieceWith(column, row);
        if (piece === undefined) this._pieces.set(this._key, piece = this._latest = new Uint8Array(PIECE_TILES * PIECE_TILES));
        piece[this.indexOf(column, row)] = 1;
    }

    private pieceWith(column: number, row: number): Uint8Array | undefined {
        const key = cellOf(pieceAlong(column), pieceAlong(row));
        if (key !== this._key) this._latest = this._pieces.get(this._key = key);
        return this._latest;
    }

    private indexOf(column: number, row: number): number {
        return (row - pieceAlong(row) * PIECE_TILES) * PIECE_TILES + column - pieceAlong(column) * PIECE_TILES;
    }
}

export function connectedTiles(map: TileMap, {column, row}: TilePlace, mostTiles = Infinity): ConnectedTiles {
    const {firstColumn, firstRow, columns, rows} = map.extent, endColumn = firstColumn + columns, endRow = firstRow + rows, letter = map.letterIn(column, row);
    const spans: TileSpan[] = [], reached = new ReachedTiles(), open = [cellOf(column, row)];
    const isOpen = (x: number, y: number): boolean => x >= firstColumn && x < endColumn && y >= firstRow && y < endRow && !reached.has(x, y) && map.letterIn(x, y) === letter;
    let tiles = 0;
    for (let cell = open.pop(); cell !== undefined; cell = open.pop()) {
        const x = columnOfCell(cell), y = rowOfCell(cell);
        if (!isOpen(x, y)) continue;
        let first = x, end = x + 1;
        while (isOpen(first - 1, y)) first--;
        while (isOpen(end, y)) end++;
        tiles += end - first;
        if (tiles > mostTiles) return {letter, spans: [], isTooLarge: true};
        for (let at = first; at < end; at++) reached.add(at, y);
        spans.push({column: first, row: y, length: end - first});
        for (const beside of [y - 1, y + 1]) {
            let isJoined = false;
            for (let at = first; at < end; at++) {
                const isNext = isOpen(at, beside);
                if (isNext && !isJoined) open.push(cellOf(at, beside));
                isJoined = isNext;
            }
        }
    }
    return {letter, spans, isTooLarge: false};
}
