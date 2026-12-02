import {SHAPE_SPHERE} from "../shapeRecords";
import type {ShapeRecords} from "../shapeRecords";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./box";
import {CAPSULE_AXIS, CAPSULE_HALF, SHAPE_CAPSULE} from "./capsule";
import {SegmentInBox} from "./segmentInBox";
import {closestParameterToPoint, OTHER_PARAMETER, OWN_PARAMETER, PARAMETER_PAIR, writeClosestCapsuleParameters} from "./segments";

let inBox: SegmentInBox;
let parameters: Float64Array;
let scratchAllocated = false;

function allocateScratch(): void {
    inBox = new SegmentInBox();
    parameters = new Float64Array(PARAMETER_PAIR);
    scratchAllocated = true;
}

function pointGapSquared(capsules: Float64Array, offset: number, s: number, x: number, y: number, z: number): number {
    const axis = offset + CAPSULE_AXIS;
    const dx = capsules[offset + BOX_CENTRE_X] + capsules[axis + AXIS_X] * s - x;
    const dy = capsules[offset + BOX_CENTRE_Y] + capsules[axis + AXIS_Y] * s - y;
    const dz = capsules[offset + BOX_CENTRE_Z] + capsules[axis + AXIS_Z] * s - z;
    return dx * dx + dy * dy + dz * dz;
}

export function capsuleOverlapsSphere(capsules: ShapeRecords, capsule: number, spheres: ShapeRecords, sphere: number): boolean {
    const c = capsules.boxes, oc = capsule * BOX_STRIDE, centres = spheres.boxes, os = sphere * BOX_STRIDE;
    const x = centres[os + BOX_CENTRE_X], y = centres[os + BOX_CENTRE_Y], z = centres[os + BOX_CENTRE_Z];
    const reach = capsules.radius[capsule] + spheres.radius[sphere];
    return pointGapSquared(c, oc, closestParameterToPoint(c, oc, x, y, z), x, y, z) <= reach * reach;
}

export function capsuleOverlapsCapsule(a: ShapeRecords, ia: number, b: ShapeRecords, ib: number): boolean {
    if (!scratchAllocated) allocateScratch();
    const ca = a.boxes, oa = ia * BOX_STRIDE, cb = b.boxes, ob = ib * BOX_STRIDE, ub = ob + CAPSULE_AXIS;
    writeClosestCapsuleParameters(ca, oa, cb, ob, parameters);
    const t = parameters[OTHER_PARAMETER];
    const x = cb[ob + BOX_CENTRE_X] + cb[ub + AXIS_X] * t, y = cb[ob + BOX_CENTRE_Y] + cb[ub + AXIS_Y] * t, z = cb[ob + BOX_CENTRE_Z] + cb[ub + AXIS_Z] * t;
    const reach = a.radius[ia] + b.radius[ib];
    return pointGapSquared(ca, oa, parameters[OWN_PARAMETER], x, y, z) <= reach * reach;
}

export function capsuleOverlapsBox(capsules: ShapeRecords, capsule: number, boxes: ShapeRecords, box: number): boolean {
    if (!scratchAllocated) allocateScratch();
    const c = capsules.boxes, oc = capsule * BOX_STRIDE, radius = capsules.radius[capsule];
    inBox.load(c, oc, boxes.boxes, box * BOX_STRIDE);
    return inBox.gapSquaredAt(inBox.closestParameter(c[oc + CAPSULE_HALF])) <= radius * radius;
}

function capsuleOverlapsShape(capsules: ShapeRecords, capsule: number, others: ShapeRecords, other: number): boolean {
    const kind = others.kind[other];
    if (kind === SHAPE_SPHERE) return capsuleOverlapsSphere(capsules, capsule, others, other);
    if (kind === SHAPE_CAPSULE) return capsuleOverlapsCapsule(capsules, capsule, others, other);
    return capsuleOverlapsBox(capsules, capsule, others, other);
}

export function capsulePairOverlaps(a: ShapeRecords, ia: number, b: ShapeRecords, ib: number): boolean {
    return a.kind[ia] === SHAPE_CAPSULE ? capsuleOverlapsShape(a, ia, b, ib) : capsuleOverlapsShape(b, ib, a, ia);
}
