import {MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../math/mat4Layout";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2, writeAxis} from "./box";
import {COLUMN_STRIDE, COLUMN_X, COLUMN_Y, COLUMN_Z, columnLength, ROW_X, ROW_Y, ROW_Z} from "./matrixColumns";

const DEGENERATE_LENGTH = 1e-12;
const UNIT = 1, NONE = 0;

function writeUnitAxis(box: Float64Array, axisOffset: number, x: number, y: number, z: number, length: number): void {
    writeAxis(box, axisOffset, x / length, y / length, z / length);
}

function writePerpendicularAxis(box: Float64Array, axisOffset: number, ax: number, ay: number, az: number): void {
    const absX = Math.abs(ax), absY = Math.abs(ay), absZ = Math.abs(az);
    const ex = absX <= absY && absX <= absZ ? UNIT : NONE;
    const ey = ex === NONE && absY <= absZ ? UNIT : NONE;
    const ez = ex === NONE && ey === NONE ? UNIT : NONE;
    const along = ex * ax + ey * ay + ez * az;
    const x = ex - along * ax, y = ey - along * ay, z = ez - along * az;
    writeUnitAxis(box, axisOffset, x, y, z, Math.sqrt(x * x + y * y + z * z));
}

function writeFirstAxis(matrix: Float32Array, column: number, length: number, box: Float64Array, axisOffset: number): void {
    if (length <= DEGENERATE_LENGTH) writeAxis(box, axisOffset, UNIT, NONE, NONE);
    else writeUnitAxis(box, axisOffset, matrix[column + ROW_X], matrix[column + ROW_Y], matrix[column + ROW_Z], length);
}

function writeSecondAxis(matrix: Float32Array, column: number, box: Float64Array, firstOffset: number, axisOffset: number): void {
    const ax = box[firstOffset + AXIS_X], ay = box[firstOffset + AXIS_Y], az = box[firstOffset + AXIS_Z];
    const cx = matrix[column + ROW_X], cy = matrix[column + ROW_Y], cz = matrix[column + ROW_Z];
    const along = cx * ax + cy * ay + cz * az;
    const x = cx - along * ax, y = cy - along * ay, z = cz - along * az;
    const length = Math.sqrt(x * x + y * y + z * z);
    if (length <= DEGENERATE_LENGTH) writePerpendicularAxis(box, axisOffset, ax, ay, az);
    else writeUnitAxis(box, axisOffset, x, y, z, length);
}

function writeThirdAxis(box: Float64Array, firstOffset: number, secondOffset: number, axisOffset: number): void {
    const ax = box[firstOffset + AXIS_X], ay = box[firstOffset + AXIS_Y], az = box[firstOffset + AXIS_Z];
    const bx = box[secondOffset + AXIS_X], by = box[secondOffset + AXIS_Y], bz = box[secondOffset + AXIS_Z];
    writeAxis(box, axisOffset, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
}

export function writeBoxFromMatrix(matrix: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number, box: Float64Array, boxOffset: number): void {
    box[boxOffset + BOX_CENTRE_X] = matrix[offset + MAT4_TRANSLATION_X];
    box[boxOffset + BOX_CENTRE_Y] = matrix[offset + MAT4_TRANSLATION_Y];
    box[boxOffset + BOX_CENTRE_Z] = matrix[offset + MAT4_TRANSLATION_Z];
    const first = boxOffset + BOX_AXIS_0, second = boxOffset + BOX_AXIS_1;
    const lengthX = columnLength(matrix, offset, COLUMN_X);
    writeFirstAxis(matrix, offset + COLUMN_X * COLUMN_STRIDE, lengthX, box, first);
    writeSecondAxis(matrix, offset + COLUMN_Y * COLUMN_STRIDE, box, first, second);
    writeThirdAxis(box, first, second, boxOffset + BOX_AXIS_2);
    box[boxOffset + BOX_HALF_0] = halfX * lengthX;
    box[boxOffset + BOX_HALF_1] = halfY * columnLength(matrix, offset, COLUMN_Y);
    box[boxOffset + BOX_HALF_2] = halfZ * columnLength(matrix, offset, COLUMN_Z);
}
