import {collideCapsulePairInto} from "./contacts/capsuleContacts";
import type {ShapeExtension} from "./shapeExtensions";
import {capsuleCastDistance, writeCapsuleCastContact} from "./shapes/capsuleCasts";
import {capsulePairOverlaps} from "./shapes/capsuleOverlap";
import {addCapsuleInertia, capsuleWeight} from "./solver/capsuleInertia";

export const CAPSULE_SHAPE_EXTENSION: ShapeExtension = {
    overlaps: capsulePairOverlaps,
    castDistance: capsuleCastDistance,
    writeCastContact: writeCapsuleCastContact,
    collideInto: collideCapsulePairInto,
    weight: capsuleWeight,
    addInertia: addCapsuleInertia,
};
