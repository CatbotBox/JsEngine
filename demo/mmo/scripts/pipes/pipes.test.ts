import {describe, expect, test} from "@jsengine/engine/testing";
import type {PipeLetter, PipeWorkPlan} from "../../generated/resources";
import {PipePart, PipePlace, PipeHand, PipeShape} from "./pipeComponents";
import {laidPipeAt, placeNumberOf} from "./pipePlaces";
import {CHOOSABLE_SHAPES, openingsOf, PipeSide, shapeAfter} from "./pipeShapes";
import {plannedPipesOf} from "./pipeWorkPlan";
import {steamFlowOf} from "./steamFlow";
import type {PipeCell} from "./steamFlow";

const {Up, Right, Down, Left} = PipeSide;
const LETTERS: readonly PipeLetter[] = [
    {letter: "V", part: "Valve", shape: "End", turns: 1}, {letter: "I", part: "Inlet", shape: "End", turns: 3}, {letter: "o", part: "Gap", shape: "None", turns: 0},
];
const PLAN: PipeWorkPlan = {id: "test", x: 0, y: 0, rows: [".oI", "Vo.", ".oI"], crateXUnits: 0, crateYUnits: 0, bridge: {leftUnits: 0, topUnits: 0, widthUnits: 0, heightUnits: 0, tile: ""}, shutter: [], helps: "", breaksAfterMs: 0, breaksPipes: 0};
const RIGHT: Readonly<Record<string, readonly [PipeShape, number]>> = {"1,0": [PipeShape.Bend, 1], "1,1": [PipeShape.Tee, 2], "1,2": [PipeShape.Bend, 0]};

function laidWith(pipes: Readonly<Record<string, readonly [PipeShape, number]>>): PipeCell[] {
    return plannedPipesOf(PLAN, LETTERS, 4).map(({column, row, part, shape, turns}) => {
        const laid = pipes[`${column},${row}`];
        return laid === undefined ? {column, row, part, shape, turns} : {column, row, part, shape: laid[0], turns: laid[1]};
    });
}

describe("pipes", () => {
    test("turn clockwise, and four turns are none", () => {
        expect([0, 1, 2, 3, 4].map(turns => openingsOf(PipeShape.Bend, turns))).toEqual([Up | Right, Right | Down, Down | Left, Left | Up, Up | Right]);
        expect([openingsOf(PipeShape.Straight, 1), openingsOf(PipeShape.Tee, 2), openingsOf(PipeShape.None, 3)]).toEqual([Left | Right, Up | Down | Left, 0]);
    });

    test("the shapes to choose go round", () => {
        expect(CHOOSABLE_SHAPES.map(shapeAfter)).toEqual([PipeShape.Bend, PipeShape.Tee, PipeShape.Straight]);
    });

    test("are planned as letters, with the middle of the plan at its site", () => {
        const pipes = plannedPipesOf(PLAN, LETTERS, 4);
        expect([pipes.length, pipes.filter(({part}) => part === PipePart.Gap).length]).toEqual([6, 3]);
        expect(pipes.filter(({part}) => part === PipePart.Valve).map(({xUnits, yUnits}) => [xUnits, yUnits])).toEqual([[-4, 0]]);
    });
});

describe("steam", () => {
    test("reaches every inlet through the right pipes, and nothing leaks", () => {
        const {leaks, reachesEveryInlet, reached} = steamFlowOf(laidWith(RIGHT));
        expect([leaks.length, reachesEveryInlet, reached.length]).toEqual([0, true, 6]);
    });

    test("leaks at the valve when nothing is there", () => {
        const {leaks, reachesEveryInlet} = steamFlowOf(laidWith({}));
        expect([leaks.map(({towards}) => towards.side), reachesEveryInlet]).toEqual([[Right], false]);
    });

    test("leaks where a pipe is turned the wrong way, and goes on elsewhere", () => {
        const {leaks, reachesEveryInlet, reached} = steamFlowOf(laidWith({...RIGHT, "1,2": [PipeShape.Bend, 1]}));
        expect([leaks.map(({cell, towards}) => [cell.column, cell.row, towards.side]), reachesEveryInlet, reached.length]).toEqual([[[1, 1, Down]], false, 4]);
    });
});

test("what a player has just laid shows at once, until somebody changes it later", () => {
    const place = Object.assign(new PipePlace(), {column: 2, row: 1}), hand = Object.assign(new PipeHand(), {place: placeNumberOf(place), shape: PipeShape.Bend, turns: 1, changedTick: 20});
    expect(laidPipeAt(place, hand).shape).toBe(PipeShape.Bend);
    Object.assign(place, {shape: PipeShape.Tee, changedTick: 30});
    expect(laidPipeAt(place, hand).shape).toBe(PipeShape.Tee);
    expect(laidPipeAt(Object.assign(new PipePlace(), {column: 3}), hand).shape).toBe(PipeShape.None);
});
