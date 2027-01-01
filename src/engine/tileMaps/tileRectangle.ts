import {EMPTY_LETTER} from "./tileMap";
import type {TileMap} from "./tileMap";

export interface TileRectangle {
    readonly firstColumn: number;
    readonly firstRow: number;
    readonly columns: number;
    readonly rows: number;
}

export interface TileMapBounds {
    readonly xMin: number;
    readonly yMin: number;
    readonly xMax: number;
    readonly yMax: number;
}

export function tileRectangleOf({firstColumn, firstRow, columns, rowCount}: TileMap): TileRectangle {
    return {firstColumn, firstRow, columns, rows: rowCount};
}

export function tileCountOf({columns, rows}: TileRectangle): number {
    return columns * rows;
}

export function isSameRectangle(a: TileRectangle, b: TileRectangle): boolean {
    return a.firstColumn === b.firstColumn && a.firstRow === b.firstRow && a.columns === b.columns && a.rows === b.rows;
}

export function rectangleAround(a: TileRectangle, b: TileRectangle): TileRectangle {
    if (tileCountOf(a) === 0) return b;
    if (tileCountOf(b) === 0) return a;
    const firstColumn = Math.min(a.firstColumn, b.firstColumn), firstRow = Math.min(a.firstRow, b.firstRow);
    return {
        firstColumn, firstRow,
        columns: Math.max(a.firstColumn + a.columns, b.firstColumn + b.columns) - firstColumn,
        rows: Math.max(a.firstRow + a.rows, b.firstRow + b.rows) - firstRow,
    };
}

export function tileMapBounds(map: TileMap, x: number, y: number): TileMapBounds {
    const width = map.tileSet?.tileWidthUnits ?? 0, height = map.tileSet?.tileHeightUnits ?? 0, xMin = x + map.firstColumn * width, yMin = y + map.firstRow * height;
    return {xMin, yMin, xMax: xMin + map.columns * width, yMax: yMin + map.rowCount * height};
}

export function resizeTileMap(map: TileMap, {firstColumn, firstRow, columns, rows}: TileRectangle): void {
    const resized = Array.from({length: columns === 0 ? 0 : rows}, (_, row) =>
        Array.from({length: columns}, (_, column) => map.letterAt(map.cellIn(firstColumn + column, firstRow + row))).join(""));
    map.rows = resized;
    map.firstColumn = firstColumn;
    map.firstRow = firstRow;
}

export function rectangleOfTiles(map: TileMap): TileRectangle {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (let row = 0; row < map.rowCount; row++) {
        for (let column = 0; column < map.columns; column++) {
            if (map.letterAt(row * map.columns + column) === EMPTY_LETTER) continue;
            left = Math.min(left, column);
            right = Math.max(right, column);
            top = Math.min(top, row);
            bottom = row;
        }
    }
    if (right < left) return {firstColumn: map.firstColumn, firstRow: map.firstRow, columns: 0, rows: 0};
    return {firstColumn: map.firstColumn + left, firstRow: map.firstRow + top, columns: right - left + 1, rows: bottom - top + 1};
}
