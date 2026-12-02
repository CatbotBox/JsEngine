import {AABB_STRIDE} from "../datatypes/aabb";
import type {ColliderParts} from "./colliderParts";
import type {OwnerSlots} from "./ownerSlots";
import {aabbOverlapsAabb} from "./shapes/aabb";
import {shapesOverlap} from "./shapeOverlap";
import type {ShapeRecords} from "./shapeRecords";

const SINGLE_PART = 1;

export function ownerOverlapsShape(parts: ColliderParts, slots: OwnerSlots, slot: number, shapes: ShapeRecords, shape: number): boolean {
    const byOwner = parts.byOwner, first = slots.firstPart[slot], end = first + slots.partCount[slot];
    for (let k = first; k < end; k++) if (shapesOverlap(parts, byOwner[k], shapes, shape)) return true;
    return false;
}

export function ownersOverlap(parts: ColliderParts, slots: OwnerSlots, slotA: number, slotB: number): boolean {
    const byOwner = parts.byOwner, firstA = slots.firstPart[slotA], endA = firstA + slots.partCount[slotA];
    const checkUnionOfB = slots.partCount[slotB] > SINGLE_PART, unionOfB = slotB * AABB_STRIDE;
    for (let k = firstA; k < endA; k++) {
        const part = byOwner[k];
        if (checkUnionOfB && !aabbOverlapsAabb(parts.bounds, part * AABB_STRIDE, slots.bounds, unionOfB)) continue;
        if (ownerOverlapsShape(parts, slots, slotB, parts, part)) return true;
    }
    return false;
}
