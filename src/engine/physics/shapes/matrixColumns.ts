import {MAT4_ELEMENT} from "../../math/mat4Layout";

export const COLUMN_STRIDE = MAT4_ELEMENT.m01 - MAT4_ELEMENT.m00;
export const ROW_X = MAT4_ELEMENT.m00, ROW_Y = MAT4_ELEMENT.m10, ROW_Z = MAT4_ELEMENT.m20;
export const COLUMN_X = 0, COLUMN_Y = 1, COLUMN_Z = 2;

function columnLengthSquared(matrix: Float32Array, offset: number, column: number): number {
    const o = offset + column * COLUMN_STRIDE;
    const x = matrix[o + ROW_X], y = matrix[o + ROW_Y], z = matrix[o + ROW_Z];
    return x * x + y * y + z * z;
}

export function columnLength(matrix: Float32Array, offset: number, column: number): number {
    return Math.sqrt(columnLengthSquared(matrix, offset, column));
}

export function longestColumnLength(matrix: Float32Array, offset: number): number {
    const x = columnLengthSquared(matrix, offset, COLUMN_X), y = columnLengthSquared(matrix, offset, COLUMN_Y), z = columnLengthSquared(matrix, offset, COLUMN_Z);
    return Math.sqrt(x > y ? (x > z ? x : z) : (y > z ? y : z));
}
