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

export const NO_RECTANGLE: TileRectangle = {firstColumn: 0, firstRow: 0, columns: 0, rows: 0};

export function rectangleAround(a: TileRectangle, b: TileRectangle): TileRectangle {
    if (b.columns === 0) return a;
    if (a.columns === 0) return b;
    const firstColumn = Math.min(a.firstColumn, b.firstColumn), firstRow = Math.min(a.firstRow, b.firstRow);
    return {
        firstColumn, firstRow,
        columns: Math.max(a.firstColumn + a.columns, b.firstColumn + b.columns) - firstColumn,
        rows: Math.max(a.firstRow + a.rows, b.firstRow + b.rows) - firstRow,
    };
}

export function tileMapBounds({extent, tileSet}: TileMap, x: number, y: number): TileMapBounds {
    const width = tileSet?.tileWidthUnits ?? 0, height = tileSet?.tileHeightUnits ?? 0, xMin = x + extent.firstColumn * width, yMin = y + extent.firstRow * height;
    return {xMin, yMin, xMax: xMin + extent.columns * width, yMax: yMin + extent.rows * height};
}
