import {MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../math/mat4Layout";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_STRIDE, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, writeAxis} from "./box";
import {COLUMN_STRIDE, COLUMN_X, COLUMN_Y, COLUMN_Z, columnLength, ROW_X, ROW_Y, ROW_Z} from "./matrixColumns";

const DEGENERATE_LENGTH = 1e-12;
const UNIT = 1, NONE = 0;
const COLUMN_COUNT = 3;
const NEXT = 1, AFTER_NEXT = 2;

function writeUnitAxis(box: Float64Array, axisOffset: number, x: number, y: number, z: number, length: number): void {
    writeAxis(box, axisOffset, x / length, y / length, z / length);
}

function writeWorldAxis(box: Float64Array, axisOffset: number, column: number): void {
    writeAxis(box, axisOffset, column === COLUMN_X ? UNIT : NONE, column === COLUMN_Y ? UNIT : NONE, column === COLUMN_Z ? UNIT : NONE);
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

function writeFirstAxis(matrix: Float32Array, columnOffset: number, column: number, length: number, box: Float64Array, axisOffset: number): void {
    if (length <= DEGENERATE_LENGTH) writeWorldAxis(box, axisOffset, column);
    else writeUnitAxis(box, axisOffset, matrix[columnOffset + ROW_X], matrix[columnOffset + ROW_Y], matrix[columnOffset + ROW_Z], length);
}

function writeSecondAxis(matrix: Float32Array, columnOffset: number, box: Float64Array, firstOffset: number, axisOffset: number): void {
    const ax = box[firstOffset + AXIS_X], ay = box[firstOffset + AXIS_Y], az = box[firstOffset + AXIS_Z];
    const cx = matrix[columnOffset + ROW_X], cy = matrix[columnOffset + ROW_Y], cz = matrix[columnOffset + ROW_Z];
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

function columnAlongAxis(matrix: Float32Array, columnOffset: number, box: Float64Array, axisOffset: number): number {
    return Math.abs(matrix[columnOffset + ROW_X] * box[axisOffset + AXIS_X] + matrix[columnOffset + ROW_Y] * box[axisOffset + AXIS_Y]
        + matrix[columnOffset + ROW_Z] * box[axisOffset + AXIS_Z]);
}

function shortestColumn(extentX: number, extentY: number, extentZ: number): number {
    if (extentZ <= extentX && extentZ <= extentY) return COLUMN_Z;
    return extentY <= extentX ? COLUMN_Y : COLUMN_X;
}

function pick(column: number, x: number, y: number, z: number): number {
    return column === COLUMN_X ? x : column === COLUMN_Y ? y : z;
}

export function writeBoxFromMatrix(matrix: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number, box: Float64Array, boxOffset: number): void {
    box[boxOffset + BOX_CENTRE_X] = matrix[offset + MAT4_TRANSLATION_X];
    box[boxOffset + BOX_CENTRE_Y] = matrix[offset + MAT4_TRANSLATION_Y];
    box[boxOffset + BOX_CENTRE_Z] = matrix[offset + MAT4_TRANSLATION_Z];
    const lengthX = columnLength(matrix, offset, COLUMN_X), lengthY = columnLength(matrix, offset, COLUMN_Y), lengthZ = columnLength(matrix, offset, COLUMN_Z);
    const last = shortestColumn(halfX * lengthX, halfY * lengthY, halfZ * lengthZ);
    const first = (last + NEXT) % COLUMN_COUNT, second = (last + AFTER_NEXT) % COLUMN_COUNT;
    const firstColumn = offset + first * COLUMN_STRIDE, secondColumn = offset + second * COLUMN_STRIDE, lastColumn = offset + last * COLUMN_STRIDE;
    const firstAxis = boxOffset + BOX_AXIS_0 + first * BOX_AXIS_STRIDE;
    const secondAxis = boxOffset + BOX_AXIS_0 + second * BOX_AXIS_STRIDE;
    const lastAxis = boxOffset + BOX_AXIS_0 + last * BOX_AXIS_STRIDE;
    const firstLength = pick(first, lengthX, lengthY, lengthZ);
    writeFirstAxis(matrix, firstColumn, first, firstLength, box, firstAxis);
    writeSecondAxis(matrix, secondColumn, box, firstAxis, secondAxis);
    writeThirdAxis(box, firstAxis, secondAxis, lastAxis);
    box[boxOffset + BOX_HALF_0 + first] = pick(first, halfX, halfY, halfZ) * firstLength;
    box[boxOffset + BOX_HALF_0 + second] = pick(second, halfX, halfY, halfZ) * columnAlongAxis(matrix, secondColumn, box, secondAxis);
    box[boxOffset + BOX_HALF_0 + last] = pick(last, halfX, halfY, halfZ) * columnAlongAxis(matrix, lastColumn, box, lastAxis);
}
