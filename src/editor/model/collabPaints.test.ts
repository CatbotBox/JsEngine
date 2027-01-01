import {describe, expect, test} from "../../engine/testing/harness";
import {areApart, paintDiffsOf, splitPaint} from "./collabPaints";
import type {SceneFieldValues} from "../../engine/scene/sceneDocument";
import type {CollabOperation, CollabPaintTiles} from "../project/collabProtocol";

const PATH = "scenes/level.scene.json";
const MAP = 7, OTHER_MAP = 8;

function mapOf(rows: string[]): SceneFieldValues {
    return {areas: [{column: 0, row: 0, rows}]};
}

function painted(target: number, column: number, length: number, more: Partial<CollabPaintTiles> = {}): CollabPaintTiles {
    return {kind: "paintTiles", target, runs: [{column, row: 0, length, letter: "x"}], ...more};
}

function apart(remote: CollabOperation, own: CollabOperation, back?: CollabOperation): boolean {
    return areApart([{path: PATH, op: remote}], [{path: PATH, op: own, inverse: back === undefined ? [] : [{path: PATH, op: back}]}]);
}

describe("strokes that cross", () => {
    test("they may be applied in any order only if they share no tile", () => {
        expect([apart(painted(MAP, 0, 3), painted(MAP, 3, 2)), apart(painted(MAP, 0, 4), painted(MAP, 3, 2)), apart(painted(MAP, 0, 4), painted(OTHER_MAP, 3, 2))]).toEqual([true, false, true]);
    });

    test("a stroke and a new text of the same map are never apart, and other fields don't matter", () => {
        const rows: CollabOperation = {kind: "setFields", edits: [{target: MAP, typeName: "TileMap", key: "areas", value: []}]};
        const moved: CollabOperation = {kind: "setFields", edits: [{target: MAP, typeName: "LocalPosition", key: "xyz", value: [1, 2, 3]}]};
        expect([apart(rows, painted(MAP, 0, 1)), apart(painted(MAP, 0, 1), rows), apart(rows, rows), apart(moved, painted(MAP, 0, 1))]).toEqual([false, false, false, true]);
    });
});

describe("unsaved tiles", () => {
    test("two saved maps differ by the tiles between them, wherever each begins", () => {
        const diff = paintDiffsOf(MAP, {areas: [{column: 0, row: 0, rows: ["ab", "cd"]}]}, {areas: [{column: -1, row: 0, rows: [".ab", ".cx"]}]})![0];
        expect(diff.op).toEqual({kind: "paintTiles", target: MAP, runs: [{column: 1, row: 1, length: 1, letter: "x"}]});
        expect(diff.inverse[0]).toEqual({kind: "paintTiles", target: MAP, runs: [{column: 1, row: 1, length: 1, letter: "d"}]});
    });

    test("only the tiles somebody else has painted since are given up", () => {
        const {known, unknown} = splitPaint(painted(MAP, 0, 6), [{...painted(MAP, 0, 6), runs: [{column: 0, row: 0, length: 6, letter: "."}]}], [{column: 2, row: 0, length: 2, letter: "y"}]);
        expect([known.op.runs, unknown.op.runs]).toEqual([[{column: 2, row: 0, length: 2, letter: "x"}], [{column: 0, row: 0, length: 2, letter: "x"}, {column: 4, row: 0, length: 2, letter: "x"}]]);
        expect(known.inverse).toEqual([{kind: "paintTiles", target: MAP, runs: [{column: 2, row: 0, length: 2, letter: "."}]}]);
    });

    test("very many changed tiles are told in pieces that put the map back in reverse order, and a whole new text is told when there are more", () => {
        const rows = (pairs: number, letter: string): string[] => Array.from({length: pairs}, () => `.${letter}.${letter}`), pieces = paintDiffsOf(MAP, mapOf(rows(100_000, "#")), mapOf(rows(100_000, "x")))!;
        expect([pieces.length, pieces.every(({op, inverse: [back]}) => op.runs.length === back.runs.length && op.runs.length <= 20_000)]).toEqual([10, true]);
        expect(paintDiffsOf(MAP, mapOf(rows(200_001, "#")), mapOf(rows(200_001, "x")))).toBeUndefined();
    });
});
