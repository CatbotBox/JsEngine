import {AABB_STRIDE} from "../datatypes/aabb";
import {MAT4_FLOATS, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3, ReadonlyVec4} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import {writeAabb} from "./shapes/aabb";
import {BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_STRIDE, writeAlignedBox, writeBoxBounds} from "./shapes/box";
import {writeBoxFromMatrix} from "./shapes/boxFromMatrix";
import {COLUMN_X, COLUMN_Y, COLUMN_Z, columnLength, longestColumnLength} from "./shapes/matrixColumns";
import {HALF} from "../math/units";

export const SHAPE_SPHERE = 0, SHAPE_AABB = 1, SHAPE_BOX = 2;

const BUILT_IN_SHAPE_BITS = 2;
export const FIRST_EXTENSION_SHAPE = 1 << BUILT_IN_SHAPE_BITS;

const GROWTH_FACTOR = 2;
const NO_RADIUS = 0;
const MATRIX_START = 0;
const UNIT_SCALE = 1;
const rotatedBoxMatrix = new Float32Array(MAT4_FLOATS);

function grownFloats(from: Float64Array, length: number): Float64Array {
    const grown = new Float64Array(length);
    grown.set(from);
    return grown;
}

export class ShapeRecords {
    public kind: Uint8Array;
    public bounds: Float64Array;
    public boxes: Float64Array;
    public radius: Float64Array;

    public constructor(capacity: number) {
        this.kind = new Uint8Array(capacity);
        this.bounds = new Float64Array(capacity * AABB_STRIDE);
        this.boxes = new Float64Array(capacity * BOX_STRIDE);
        this.radius = new Float64Array(capacity);
    }

    public get capacity(): number {
        return this.kind.length;
    }

    public ensureCapacity(count: number): void {
        if (count <= this.capacity) return;
        const capacity = Math.max(count, this.capacity * GROWTH_FACTOR);
        this.grow(capacity);
    }

    protected grow(capacity: number): void {
        const kind = new Uint8Array(capacity);
        kind.set(this.kind);
        this.kind = kind;
        this.bounds = grownFloats(this.bounds, capacity * AABB_STRIDE);
        this.boxes = grownFloats(this.boxes, capacity * BOX_STRIDE);
        this.radius = grownFloats(this.radius, capacity);
    }

    public setSphere(index: number, x: number, y: number, z: number, radius: number): void {
        const o = index * BOX_STRIDE, boxes = this.boxes;
        this.kind[index] = SHAPE_SPHERE;
        this.radius[index] = radius;
        boxes[o + BOX_CENTRE_X] = x;
        boxes[o + BOX_CENTRE_Y] = y;
        boxes[o + BOX_CENTRE_Z] = z;
        writeAabb(this.bounds, index * AABB_STRIDE, x - radius, y - radius, z - radius, x + radius, y + radius, z + radius);
    }

    public setAabb(index: number, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): void {
        this.kind[index] = SHAPE_AABB;
        this.radius[index] = NO_RADIUS;
        writeAlignedBox(this.boxes, index * BOX_STRIDE, (minX + maxX) * HALF, (minY + maxY) * HALF, (minZ + maxZ) * HALF,
            (maxX - minX) * HALF, (maxY - minY) * HALF, (maxZ - minZ) * HALF);
        writeAabb(this.bounds, index * AABB_STRIDE, minX, minY, minZ, maxX, maxY, maxZ);
    }

    public setSphereFromMatrix(index: number, matrix: Float32Array, offset: number, radiusUnits: number): void {
        this.setSphere(index, matrix[offset + MAT4_TRANSLATION_X], matrix[offset + MAT4_TRANSLATION_Y], matrix[offset + MAT4_TRANSLATION_Z],
            radiusUnits * longestColumnLength(matrix, offset));
    }

    public setAabbFromMatrix(index: number, matrix: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void {
        const x = matrix[offset + MAT4_TRANSLATION_X], y = matrix[offset + MAT4_TRANSLATION_Y], z = matrix[offset + MAT4_TRANSLATION_Z];
        const extentX = halfX * columnLength(matrix, offset, COLUMN_X);
        const extentY = halfY * columnLength(matrix, offset, COLUMN_Y);
        const extentZ = halfZ * columnLength(matrix, offset, COLUMN_Z);
        this.setAabb(index, x - extentX, y - extentY, z - extentZ, x + extentX, y + extentY, z + extentZ);
    }

    public setRotatedBox(index: number, centre: ReadonlyVec3, halfExtents: ReadonlyVec3, rotation: ReadonlyVec4): void {
        LocalToWorld.fromTRSAt(rotatedBoxMatrix, MATRIX_START, Vec.x(centre), Vec.y(centre), Vec.z(centre),
            Vec.x(rotation), Vec.y(rotation), Vec.z(rotation), Vec.w(rotation), UNIT_SCALE, UNIT_SCALE, UNIT_SCALE);
        this.setBoxFromMatrix(index, rotatedBoxMatrix, MATRIX_START, Vec.x(halfExtents), Vec.y(halfExtents), Vec.z(halfExtents));
    }

    public setBoxFromMatrix(index: number, matrix: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void {
        this.kind[index] = SHAPE_BOX;
        this.radius[index] = NO_RADIUS;
        const boxOffset = index * BOX_STRIDE;
        writeBoxFromMatrix(matrix, offset, halfX, halfY, halfZ, this.boxes, boxOffset);
        writeBoxBounds(this.boxes, boxOffset, this.bounds, index * AABB_STRIDE);
    }
}
