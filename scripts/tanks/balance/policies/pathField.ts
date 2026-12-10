import {NO_BLOCK} from "../../../../demo/tanks/scripts/arenaBlocks";
import type {ArenaBlocks} from "../../../../demo/tanks/scripts/arenaBlocks";

const CELL_UNITS = 1;
const HALF_CELL = 0.5;
const UNREACHED = -1;
const FREE = 1;
const BLOCKED = 0;
const SIDES = 2;
const START_STEPS = 0;
const ONE_STEP = 1;
const NEIGHBOURS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class PathField {
    private readonly free: Uint8Array;
    private readonly steps: Int32Array;
    private readonly queue: Int32Array;
    private readonly columns: number;
    private readonly rows: number;
    private readonly minX: number;
    private readonly minY: number;

    public constructor(blocks: ArenaBlocks, halfWidthUnits: number, halfHeightUnits: number, tankHalfUnits: number) {
        this.minX = -halfWidthUnits;
        this.minY = -halfHeightUnits;
        this.columns = Math.ceil(SIDES * halfWidthUnits / CELL_UNITS);
        this.rows = Math.ceil(SIDES * halfHeightUnits / CELL_UNITS);
        const cells = this.columns * this.rows;
        this.free = new Uint8Array(cells);
        this.steps = new Int32Array(cells);
        this.queue = new Int32Array(cells);
        for (let row = 0; row < this.rows; row++) {
            for (let column = 0; column < this.columns; column++) {
                const x = this.minX + (column + HALF_CELL) * CELL_UNITS, y = this.minY + (row + HALF_CELL) * CELL_UNITS;
                this.free[row * this.columns + column] = blocks.blockOverlapping(x, y, tankHalfUnits, tankHalfUnits) === NO_BLOCK ? FREE : BLOCKED;
            }
        }
    }

    public spreadFrom(x: number, y: number): void {
        const steps = this.steps, queue = this.queue, start = this.nearestFreeCell(x, y);
        steps.fill(UNREACHED);
        if (start === UNREACHED) return;
        let head = 0, tail = 0;
        steps[start] = START_STEPS;
        queue[tail++] = start;
        while (head < tail) {
            const cell = queue[head++], column = cell % this.columns, row = (cell - column) / this.columns;
            for (const [dx, dy] of NEIGHBOURS) {
                const nextColumn = column + dx, nextRow = row + dy;
                if (nextColumn < 0 || nextRow < 0 || nextColumn >= this.columns || nextRow >= this.rows) continue;
                const next = nextRow * this.columns + nextColumn;
                if (this.free[next] === BLOCKED || steps[next] !== UNREACHED) continue;
                steps[next] = steps[cell] + ONE_STEP;
                queue[tail++] = next;
            }
        }
    }

    public unitsFrom(x: number, y: number): number {
        const cell = this.nearestFreeCell(x, y);
        return cell === UNREACHED || this.steps[cell] === UNREACHED ? Number.POSITIVE_INFINITY : this.steps[cell] * CELL_UNITS;
    }

    private nearestFreeCell(x: number, y: number): number {
        const column = Math.floor((x - this.minX) / CELL_UNITS), row = Math.floor((y - this.minY) / CELL_UNITS);
        if (column < 0 || row < 0 || column >= this.columns || row >= this.rows) return UNREACHED;
        const cell = row * this.columns + column;
        if (this.free[cell] === FREE) return cell;
        for (const [dx, dy] of NEIGHBOURS) {
            const nextColumn = column + dx, nextRow = row + dy;
            if (nextColumn < 0 || nextRow < 0 || nextColumn >= this.columns || nextRow >= this.rows) continue;
            if (this.free[nextRow * this.columns + nextColumn] === FREE) return nextRow * this.columns + nextColumn;
        }
        return UNREACHED;
    }
}
