import {AABB_STRIDE} from "../datatypes/aabb";
import {shapeExtensionOf} from "./shapeExtensions";
import {aabbOverlapsAabb, sphereOverlapsAabb} from "./shapes/aabb";
import {BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE} from "./shapes/box";
import {boxOverlapsBox, sphereOverlapsBox} from "./shapes/boxOverlap";
import {sphereOverlapsSphere} from "./shapes/sphere";
import {FIRST_EXTENSION_SHAPE, SHAPE_AABB, SHAPE_SPHERE} from "./shapeRecords";
import type {ShapeRecords} from "./shapeRecords";

function spheresOverlap(a: ShapeRecords, ia: number, b: ShapeRecords, ib: number): boolean {
    const oa = ia * BOX_STRIDE, ob = ib * BOX_STRIDE, ca = a.boxes, cb = b.boxes;
    return sphereOverlapsSphere(ca[oa + BOX_CENTRE_X], ca[oa + BOX_CENTRE_Y], ca[oa + BOX_CENTRE_Z], a.radius[ia],
        cb[ob + BOX_CENTRE_X], cb[ob + BOX_CENTRE_Y], cb[ob + BOX_CENTRE_Z], b.radius[ib]);
}

function sphereOverlapsShape(sphere: ShapeRecords, is: number, other: ShapeRecords, io: number): boolean {
    const o = is * BOX_STRIDE, centres = sphere.boxes;
    const x = centres[o + BOX_CENTRE_X], y = centres[o + BOX_CENTRE_Y], z = centres[o + BOX_CENTRE_Z], radius = sphere.radius[is];
    return other.kind[io] === SHAPE_AABB
        ? sphereOverlapsAabb(x, y, z, radius, other.bounds, io * AABB_STRIDE)
        : sphereOverlapsBox(x, y, z, radius, other.boxes, io * BOX_STRIDE);
}

export function shapesOverlap(a: ShapeRecords, ia: number, b: ShapeRecords, ib: number): boolean {
    const kindA = a.kind[ia], kindB = b.kind[ib];
    if (kindA === SHAPE_SPHERE && kindB === SHAPE_SPHERE) return spheresOverlap(a, ia, b, ib);
    if (!aabbOverlapsAabb(a.bounds, ia * AABB_STRIDE, b.bounds, ib * AABB_STRIDE)) return false;
    if ((kindA | kindB) >= FIRST_EXTENSION_SHAPE) return shapeExtensionOf(kindA > kindB ? kindA : kindB).overlaps(a, ia, b, ib);
    if (kindA === SHAPE_SPHERE) return sphereOverlapsShape(a, ia, b, ib);
    if (kindB === SHAPE_SPHERE) return sphereOverlapsShape(b, ib, a, ia);
    if (kindA === SHAPE_AABB && kindB === SHAPE_AABB) return true;
    return boxOverlapsBox(a.boxes, ia * BOX_STRIDE, b.boxes, ib * BOX_STRIDE);
}
