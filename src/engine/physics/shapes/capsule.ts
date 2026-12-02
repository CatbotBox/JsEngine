import {AABB_STRIDE} from "../../datatypes/aabb";
import {MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../math/mat4Layout";
import {FIRST_EXTENSION_SHAPE} from "../shapeRecords";
import type {ShapeRecords} from "../shapeRecords";
import {writeAabb} from "./aabb";
import {AXIS_X, AXIS_Y, BOX_AXIS_1, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_1, BOX_STRIDE, writeAxis} from "./box";
import {COLUMN_STRIDE, COLUMN_X, COLUMN_Y, COLUMN_Z, columnLength, ROW_X, ROW_Y, ROW_Z} from "./matrixColumns";

export const SHAPE_CAPSULE = FIRST_EXTENSION_SHAPE;
export const CAPSULE_AXIS = BOX_AXIS_1, CAPSULE_HALF = BOX_HALF_1;

const DEGENERATE_LENGTH = 1e-12;
const UNIT = 1, NONE = 0;
const NO_HALF = 0;
const FLAT_Z = 0;

export function setCapsule(records: ShapeRecords, index: number, x: number, y: number, z: number, axisX: number, axisY: number, axisZ: number,
                           halfUnits: number, radiusUnits: number): void {
    const o = index * BOX_STRIDE, boxes = records.boxes;
    records.kind[index] = SHAPE_CAPSULE;
    records.radius[index] = radiusUnits;
    boxes[o + BOX_CENTRE_X] = x;
    boxes[o + BOX_CENTRE_Y] = y;
    boxes[o + BOX_CENTRE_Z] = z;
    writeAxis(boxes, o + CAPSULE_AXIS, axisX, axisY, axisZ);
    boxes[o + CAPSULE_HALF] = halfUnits;
    const extentX = Math.abs(axisX) * halfUnits + radiusUnits;
    const extentY = Math.abs(axisY) * halfUnits + radiusUnits;
    const extentZ = Math.abs(axisZ) * halfUnits + radiusUnits;
    writeAabb(records.bounds, index * AABB_STRIDE, x - extentX, y - extentY, z - extentZ, x + extentX, y + extentY, z + extentZ);
}

export function setCapsuleFromMatrix(records: ShapeRecords, index: number, matrix: Float32Array, offset: number, radiusUnits: number, halfHeightUnits: number): void {
    const column = offset + COLUMN_Y * COLUMN_STRIDE;
    const ax = matrix[column + ROW_X], ay = matrix[column + ROW_Y], az = matrix[column + ROW_Z];
    const length = Math.sqrt(ax * ax + ay * ay + az * az);
    const radius = radiusUnits * Math.max(columnLength(matrix, offset, COLUMN_X), columnLength(matrix, offset, COLUMN_Z));
    const x = matrix[offset + MAT4_TRANSLATION_X], y = matrix[offset + MAT4_TRANSLATION_Y], z = matrix[offset + MAT4_TRANSLATION_Z];
    if (length <= DEGENERATE_LENGTH) setCapsule(records, index, x, y, z, NONE, UNIT, NONE, NO_HALF, radius);
    else setCapsule(records, index, x, y, z, ax / length, ay / length, az / length, Math.abs(halfHeightUnits) * length, radius);
}

export function dropCapsuleZ(records: ShapeRecords, index: number): void {
    const o = index * BOX_STRIDE, boxes = records.boxes, axis = o + CAPSULE_AXIS;
    const ax = boxes[axis + AXIS_X], ay = boxes[axis + AXIS_Y], planar = Math.sqrt(ax * ax + ay * ay);
    const x = boxes[o + BOX_CENTRE_X], y = boxes[o + BOX_CENTRE_Y], radius = records.radius[index];
    if (planar <= DEGENERATE_LENGTH) setCapsule(records, index, x, y, FLAT_Z, NONE, UNIT, NONE, NO_HALF, radius);
    else setCapsule(records, index, x, y, FLAT_Z, ax / planar, ay / planar, FLAT_Z, boxes[o + CAPSULE_HALF] * planar, radius);
}
