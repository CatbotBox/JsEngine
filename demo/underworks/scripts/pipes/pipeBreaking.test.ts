import {describe, expect, test} from "@jsengine/engine/testing";
import {fittingTurns, pipesToBreak} from "./pipeBreaking";
import {PipePart, PipeShape} from "./pipeComponents";
import {openingsOf, PipeSide} from "./pipeShapes";
import type {PipeCell} from "./steamFlow";

const {Up, Right, Down, Left} = PipeSide;

function cell(column: number, row: number, shape: PipeShape, turns = 0, part: PipePart = PipePart.Gap): PipeCell {
    return {column, row, part, shape, turns};
}

describe("breaking", () => {
    const cells = [cell(0, 0, PipeShape.End, 1, PipePart.Valve), cell(1, 0, PipeShape.Straight, 1), cell(2, 0, PipeShape.None), cell(3, 0, PipeShape.Bend), cell(4, 0, PipeShape.Straight)];

    test("takes only pipes that somebody laid, each once, and never more than there are", () => {
        expect(pipesToBreak(cells, 2, () => 0).map(({column}) => column)).toEqual([1, 3]);
        expect(pipesToBreak(cells, 9, length => length - 1).map(({column}) => column)).toEqual([4, 3, 1]);
    });
});

describe("a wrench that fits by itself", () => {
    test("turns a pipe to join as many neighbours as it can", () => {
        const left = cell(0, 1, PipeShape.Straight, 1), above = cell(1, 0, PipeShape.Straight), place = {column: 1, row: 1};
        expect(openingsOf(PipeShape.Bend, fittingTurns(PipeShape.Bend, place, [left, above]))).toBe(Up | Left);
        expect(openingsOf(PipeShape.Straight, fittingTurns(PipeShape.Straight, place, [left]))).toBe(Left | Right);
        expect(openingsOf(PipeShape.Tee, fittingTurns(PipeShape.Tee, place, [left, above, cell(1, 2, PipeShape.Straight)]))).toBe(Up | Left | Down);
    });

    test("leaves it as it is where nothing is beside it", () => {
        expect(fittingTurns(PipeShape.Bend, {column: 5, row: 5}, [])).toBe(0);
    });
});
