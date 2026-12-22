import type {CellGrid, Footprint} from "./footprints";

export const NO_CELL = "";

export interface MergedCells {
    readonly key: string;
    readonly area: Footprint;
}

export type CellKey = (centreX: number, centreZ: number) => string;

export function mergedCells(grid: CellGrid, keyAt: CellKey): readonly MergedCells[] {
    const {columns, rows, xLines, zLines} = grid, keys: string[] = [], merged: MergedCells[] = [];
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) keys.push(keyAt(grid.centreX(column), grid.centreZ(row)));
    }
    const rowMatches = (key: string, row: number, start: number, end: number): boolean => {
        for (let column = start; column < end; column++) if (keys[row * columns + column] !== key) return false;
        return true;
    };
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            const key = keys[row * columns + column];
            if (key === NO_CELL) continue;
            let endColumn = column + 1, endRow = row + 1;
            while (endColumn < columns && keys[row * columns + endColumn] === key) endColumn++;
            while (endRow < rows && rowMatches(key, endRow, column, endColumn)) endRow++;
            for (let taken = row; taken < endRow; taken++) keys.fill(NO_CELL, taken * columns + column, taken * columns + endColumn);
            merged.push({key, area: {minX: xLines[column], maxX: xLines[endColumn], minZ: zLines[row], maxZ: zLines[endRow]}});
        }
    }
    return merged;
}
