import {describe, expect, test} from "../../testing/harness";
import {MAT4_FLOATS} from "../../math/mat4Layout";
import {LocalToWorld} from "../../translation/localToWorld";
import {COLUMN_X, COLUMN_Y, COLUMN_Z, columnLength, longestColumnLength} from "./matrixColumns";

const START = 0;
const QUARTER_TURN_Z = Math.SQRT1_2;
const CLOSE_DIGITS = 5;

function rotatedScaled(sx: number, sy: number, sz: number): Float32Array {
    const matrix = new Float32Array(MAT4_FLOATS);
    LocalToWorld.fromTRSAt(matrix, START, 7, 8, 9, 0, 0, QUARTER_TURN_Z, QUARTER_TURN_Z, sx, sy, sz);
    return matrix;
}

describe("columnLength", () => {
    test("reads each axis scale back through a rotation", () => {
        const matrix = rotatedScaled(2, 3, 4);
        expect(columnLength(matrix, START, COLUMN_X)).toBeCloseTo(2, CLOSE_DIGITS);
        expect(columnLength(matrix, START, COLUMN_Y)).toBeCloseTo(3, CLOSE_DIGITS);
        expect(columnLength(matrix, START, COLUMN_Z)).toBeCloseTo(4, CLOSE_DIGITS);
    });

    test("reads a matrix stored at an offset", () => {
        const matrices = new Float32Array(2 * MAT4_FLOATS);
        matrices.set(rotatedScaled(5, 1, 1), MAT4_FLOATS);
        expect(columnLength(matrices, MAT4_FLOATS, COLUMN_X)).toBeCloseTo(5, CLOSE_DIGITS);
    });
});

describe("longestColumnLength", () => {
    test("is the largest axis scale, negative scales counting by size", () => {
        expect(longestColumnLength(rotatedScaled(2, -6, 4), START)).toBeCloseTo(6, CLOSE_DIGITS);
    });
});
