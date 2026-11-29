import {BOX_STRIDE} from "../shapes/box";
import {SHAPE_SPHERE} from "../shapeRecords";
import type {ShapeRecords} from "../shapeRecords";
import {collideBoxesInto} from "./boxContacts";
import type {ContactManifolds} from "./contactManifolds";
import {collideSphereBoxInto, collideSpheresInto, SPHERE_AS_A, SPHERE_AS_B} from "./sphereContacts";

export function collidePartsInto(out: ContactManifolds, partsA: ShapeRecords, partA: number, partsB: ShapeRecords, partB: number, ignoreZ: boolean): number {
    const sphereA = partsA.kind[partA] === SHAPE_SPHERE, sphereB = partsB.kind[partB] === SHAPE_SPHERE;
    if (sphereA && sphereB) return collideSpheresInto(out, partsA, partA, partsB, partB, ignoreZ);
    if (sphereA) return collideSphereBoxInto(out, partsA, partA, partsB, partB, SPHERE_AS_A, ignoreZ);
    if (sphereB) return collideSphereBoxInto(out, partsB, partB, partsA, partA, SPHERE_AS_B, ignoreZ);
    return collideBoxesInto(out, partsA.boxes, partA * BOX_STRIDE, partsB.boxes, partB * BOX_STRIDE, ignoreZ);
}
