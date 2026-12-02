import type {ContactManifolds} from "./contacts/contactManifolds";
import {FIRST_EXTENSION_SHAPE} from "./shapeRecords";
import type {ShapeRecords} from "./shapeRecords";

export const INERTIA_SUM_XX = 0, INERTIA_SUM_YY = 1, INERTIA_SUM_ZZ = 2, INERTIA_SUM_XY = 3, INERTIA_SUM_XZ = 4, INERTIA_SUM_YZ = 5;
export const INERTIA_SUM_COMPONENTS = 6;

const MAX_SHAPE_KIND = 255;

export interface ShapeExtension {
    overlaps(a: ShapeRecords, ia: number, b: ShapeRecords, ib: number): boolean;

    castDistance(shapes: ShapeRecords, shape: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                 castRadius: number, limit: number): number;

    writeCastContact(shapes: ShapeRecords, shape: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number,
                     castRadius: number, distance: number, out: Float64Array): void;

    collideInto(out: ContactManifolds, a: ShapeRecords, ia: number, b: ShapeRecords, ib: number, ignoreZ: boolean): number;

    weight(shapes: ShapeRecords, shape: number, ignoreZ: boolean): number;

    addInertia(shapes: ShapeRecords, shape: number, mass: number, sum: Float64Array): void;
}

const installed: (ShapeExtension | undefined)[] = [];

export function installShapeExtension(kind: number, extension: ShapeExtension): void {
    if (!(kind >= FIRST_EXTENSION_SHAPE && kind <= MAX_SHAPE_KIND)) throw new Error(`shape extension kinds run from ${FIRST_EXTENSION_SHAPE} to ${MAX_SHAPE_KIND}, got ${kind}`);
    installed[kind - FIRST_EXTENSION_SHAPE] = extension;
}

export function shapeExtensionOf(kind: number): ShapeExtension {
    const extension = installed[kind - FIRST_EXTENSION_SHAPE];
    if (extension === undefined) throw new Error(`shape kind ${kind} has no installed extension: create its collider's systems`);
    return extension;
}
