import {AABB_MAX_Z, AABB_MIN_Z, AABB_STRIDE} from "../../datatypes/aabb";
import type {ShapeRecords} from "../shapeRecords";
import {BOX_CENTRE_Z, BOX_STRIDE} from "./box";

export function dropZ(records: ShapeRecords, index: number): void {
    const centre = index * BOX_STRIDE + BOX_CENTRE_Z, boundsStart = index * AABB_STRIDE;
    const boxes = records.boxes, bounds = records.bounds, z = boxes[centre];
    boxes[centre] -= z;
    bounds[boundsStart + AABB_MIN_Z] -= z;
    bounds[boundsStart + AABB_MAX_Z] -= z;
}
