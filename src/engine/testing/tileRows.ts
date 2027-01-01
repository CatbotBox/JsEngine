import type {TileMap} from "../tileMaps/tileMap";

export function tileRows(map: TileMap, columns: number, rows: number, firstColumn = 0, firstRow = 0): string[] {
    return Array.from({length: rows}, (_, y) => Array.from({length: columns}, (_, x) => map.letterIn(firstColumn + x, firstRow + y)).join(""));
}
