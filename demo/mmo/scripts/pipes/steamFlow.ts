import {PipePart} from "./pipeComponents";
import type {PipePlace} from "./pipeComponents";
import {openingsOf, SIDE_STEPS} from "./pipeShapes";
import type {SideStep} from "./pipeShapes";

export type PipeCell = Pick<PipePlace, "column" | "row" | "part" | "shape" | "turns">;

export interface ReachedPipe<Cell> {
    readonly cell: Cell;
    readonly cameFrom: Cell | undefined;
}

export interface SteamLeak<Cell> {
    readonly cell: Cell;
    readonly towards: SideStep;
}

export interface SteamFlow<Cell> {
    readonly reached: readonly ReachedPipe<Cell>[];
    readonly leaks: readonly SteamLeak<Cell>[];
    readonly reachesEveryInlet: boolean;
}

function keyOf(column: number, row: number): string {
    return `${column},${row}`;
}

export function steamFlowOf<Cell extends PipeCell>(cells: readonly Cell[]): SteamFlow<Cell> {
    const at = new Map(cells.map(cell => [keyOf(cell.column, cell.row), cell])), seen = new Set<Cell>(), leaks: SteamLeak<Cell>[] = [];
    const reached: ReachedPipe<Cell>[] = cells.filter(({part}) => part === PipePart.Valve).map(cell => ({cell, cameFrom: undefined}));
    for (const {cell} of reached) seen.add(cell);
    for (const {cell} of reached) {
        for (const step of SIDE_STEPS) {
            if ((openingsOf(cell.shape, cell.turns) & step.side) === 0) continue;
            const next = at.get(keyOf(cell.column + step.columns, cell.row + step.rows));
            if (next === undefined || (openingsOf(next.shape, next.turns) & step.opposite) === 0) leaks.push({cell, towards: step});
            else if (!seen.has(next)) {
                seen.add(next);
                reached.push({cell: next, cameFrom: cell});
            }
        }
    }
    return {reached, leaks, reachesEveryInlet: cells.every(cell => cell.part !== PipePart.Inlet || seen.has(cell))};
}
