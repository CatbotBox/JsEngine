const LINE_START = 0;
const LINE_END = 1;

export interface CellLayer {
    readonly left: number;
    readonly top: number;
    readonly cellWidth: number;
    readonly cellHeight: number;
    readonly columns: number;
    readonly rows: number;
    stops(column: number, row: number): boolean;
}

export function firstCellFrom(edge: number, start: number, cellSize: number): number {
    return Math.max(0, Math.floor((edge - start) / cellSize));
}

export function lastCellUpTo(edge: number, start: number, cellSize: number, count: number): number {
    return Math.min(count, Math.ceil((edge - start) / cellSize)) - 1;
}

export function lineMeets(layer: CellLayer, fromX: number, fromY: number, toX: number, toY: number, halfWidth: number): boolean {
    const {left, top, cellWidth, cellHeight, columns} = layer, dx = toX - fromX, dy = toY - fromY;
    const lastRow = lastCellUpTo(Math.max(fromY, toY) + halfWidth, top, cellHeight, layer.rows);
    for (let row = firstCellFrom(Math.min(fromY, toY) - halfWidth, top, cellHeight); row <= lastRow; row++) {
        let enter = LINE_START, leave = LINE_END;
        if (dy !== 0) {
            const upper = (top + row * cellHeight - halfWidth - fromY) / dy, lower = (top + (row + 1) * cellHeight + halfWidth - fromY) / dy;
            enter = Math.max(enter, Math.min(upper, lower));
            leave = Math.min(leave, Math.max(upper, lower));
        }
        const enterX = fromX + dx * enter, leaveX = fromX + dx * leave;
        const lastColumn = lastCellUpTo(Math.max(enterX, leaveX) + halfWidth, left, cellWidth, columns);
        for (let column = firstCellFrom(Math.min(enterX, leaveX) - halfWidth, left, cellWidth); column <= lastColumn; column++) {
            if (layer.stops(column, row)) return true;
        }
    }
    return false;
}
