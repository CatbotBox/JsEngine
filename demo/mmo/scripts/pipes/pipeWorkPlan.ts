import type {PipeLetter, PipeWorkPlan} from "../../generated/resources";
import {PipePart, PipeShape} from "./pipeComponents";

const HALF = 0.5;
const ONE = 1;

export interface PlannedPipe {
    readonly column: number;
    readonly row: number;
    readonly xUnits: number;
    readonly yUnits: number;
    readonly part: PipePart;
    readonly shape: PipeShape;
    readonly turns: number;
}

function partNamed(name: string): PipePart {
    const part = Object.values(PipePart).find(each => each === name);
    if (part === undefined) throw new Error(`assets/pipes.asset.json: "${name}" is no part of a pipe work, only ${Object.values(PipePart).join(", ")}`);
    return part;
}

function shapeNamed(name: string): PipeShape {
    const shape = Object.values(PipeShape).find(each => each === name);
    if (shape === undefined) throw new Error(`assets/pipes.asset.json: "${name}" is no shape of a pipe, only ${Object.values(PipeShape).join(", ")}`);
    return shape;
}

export function plannedPipesOf({rows}: PipeWorkPlan, letters: readonly PipeLetter[], cellUnits: number): readonly PlannedPipe[] {
    const columns = Math.max(...rows.map(row => row.length));
    return rows.flatMap((text, row) => [...text].flatMap((character, column) => {
        const letter = letters.find(each => each.letter === character);
        if (letter === undefined) return [];
        return [{column, row, xUnits: (column - (columns - ONE) * HALF) * cellUnits, yUnits: (row - (rows.length - ONE) * HALF) * cellUnits, part: partNamed(letter.part), shape: shapeNamed(letter.shape), turns: letter.turns}];
    }));
}
