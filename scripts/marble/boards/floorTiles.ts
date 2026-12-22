export const TILES = 2;
const DARK_TILE = 0.84;

export interface TilePoint {
    readonly column: number;
    readonly row: number;
    readonly x: number;
    readonly y: number;
    readonly tone: number;
    readonly edge: number;
}

export function tileAt(u: number, v: number): TilePoint {
    const column = Math.floor(u * TILES), row = Math.floor(v * TILES);
    const x = u * TILES - column, y = v * TILES - row;
    const tone = (column + row) % TILES === 0 ? 1 : DARK_TILE;
    return {column, row, x, y, tone, edge: Math.min(x, 1 - x, y, 1 - y)};
}
