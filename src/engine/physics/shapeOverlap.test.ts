import {describe, expect, test} from "../testing/harness";
import {MAT4_FLOATS} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {shapesOverlap} from "./shapeOverlap";
import {ShapeRecords} from "./shapeRecords";

const START = 0;
const GAP = 0.01;
const PAIR = 2;
const A = 0, B = 1;
const TURN_45_QZ = Math.sin(Math.PI / 8), TURN_45_QW = Math.cos(Math.PI / 8);
const NO_TURN_QZ = 0, NO_TURN_QW = 1;

type Writer = (records: ShapeRecords, index: number, x: number) => void;

const sphere: Writer = (records, index, x) => records.setSphere(index, x, 0, 0, 1);
const aabb: Writer = (records, index, x) => records.setAabb(index, x - 1, -1, -1, x + 1, 1, 1);
const box: Writer = (records, index, x) => boxAt(records, index, x, 0, NO_TURN_QZ, NO_TURN_QW);

function boxAt(records: ShapeRecords, index: number, x: number, y: number, qz: number, qw: number): void {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, x, y, 0, 0, 0, qz, qw, 1, 1, 1);
    records.setBoxFromMatrix(index, matrix, START, 1, 1, 1);
}

function overlapAtDistance(first: Writer, second: Writer, distance: number): boolean {
    const records = new ShapeRecords(PAIR);
    first(records, A, 0);
    second(records, B, distance);
    const forward = shapesOverlap(records, A, records, B), backward = shapesOverlap(records, B, records, A);
    expect(backward).toBe(forward);
    return forward;
}

const PAIRS: readonly [string, Writer, Writer][] = [
    ["sphere and sphere", sphere, sphere],
    ["sphere and AABB", sphere, aabb],
    ["sphere and box", sphere, box],
    ["AABB and AABB", aabb, aabb],
    ["AABB and box", aabb, box],
    ["box and box", box, box],
];

describe("shapesOverlap", () => {
    for (const [name, first, second] of PAIRS) {
        test(`${name}: touching overlaps, just apart does not`, () => {
            expect(overlapAtDistance(first, second, 2)).toBe(true);
            expect(overlapAtDistance(first, second, 2 + GAP)).toBe(false);
        });
    }

    test("a box turned 45 degrees misses a sphere and an AABB by its unturned corner", () => {
        const records = new ShapeRecords(PAIR);
        records.setSphere(A, 0, 0, 0, 0.5);
        boxAt(records, B, 1.3, 1.3, NO_TURN_QZ, NO_TURN_QW);
        expect(shapesOverlap(records, A, records, B)).toBe(true);
        boxAt(records, B, 1.3, 1.3, TURN_45_QZ, TURN_45_QW);
        expect(shapesOverlap(records, A, records, B)).toBe(false);

        records.setAabb(A, -1, -1, -1, 1, 1, 1);
        boxAt(records, B, 1.9, 1.9, NO_TURN_QZ, NO_TURN_QW);
        expect(shapesOverlap(records, A, records, B)).toBe(true);
        boxAt(records, B, 1.9, 1.9, TURN_45_QZ, TURN_45_QW);
        expect(shapesOverlap(records, B, records, A)).toBe(false);
    });
});
