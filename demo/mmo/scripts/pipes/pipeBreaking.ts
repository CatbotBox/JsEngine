import {PipePart, PipeShape} from "./pipeComponents";
import {openingsOf, SIDE_STEPS, TURNS_AROUND} from "./pipeShapes";
import type {PipeCell} from "./steamFlow";

const NOT_TURNED = 0;
const NONE = 0;
const ONE = 1;

export function pipesToBreak<Cell extends PipeCell>(cells: readonly Cell[], count: number, indexBelow: (length: number) => number): readonly Cell[] {
    const laid = cells.filter(({part, shape}) => part === PipePart.Gap && shape !== PipeShape.None), broken: Cell[] = [];
    while (broken.length < count && laid.length > NONE) broken.push(...laid.splice(indexBelow(laid.length), ONE));
    return broken;
}

export function fittingTurns(shape: PipeShape, place: Pick<PipeCell, "column" | "row">, cells: readonly PipeCell[]): number {
    const openTowards = SIDE_STEPS.filter(({columns, rows, opposite}) => {
        const beside = cells.find(({column, row}) => column === place.column + columns && row === place.row + rows);
        return beside !== undefined && (openingsOf(beside.shape, beside.turns) & opposite) !== NONE;
    }).reduce((sides, {side}) => sides | side, NONE);
    const joined = (turns: number): number => SIDE_STEPS.filter(({side}) => (openingsOf(shape, turns) & openTowards & side) !== NONE).length;
    return Array.from({length: TURNS_AROUND}, (_, turns) => turns).reduce((best, turns) => joined(turns) > joined(best) ? turns : best, NOT_TURNED);
}
