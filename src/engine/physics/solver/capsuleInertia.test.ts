import {describe, expect, test} from "../../testing/harness";
import {makeEntityHandle} from "../../core/entity";
import {CAPSULE_SHAPE_EXTENSION} from "../capsuleShapeExtension";
import {ColliderParts} from "../colliderParts";
import {OwnerSlots} from "../ownerSlots";
import {installShapeExtension} from "../shapeExtensions";
import {setCapsule, SHAPE_CAPSULE} from "../shapes/capsule";
import {CENTRE_OFFSET_FLOATS, INERTIA_STRIDE, INERTIA_ZZ, writeCentreOffsetAndInverseInertia} from "./bodyInertia";
import {capsuleWeight} from "./capsuleInertia";

installShapeExtension(SHAPE_CAPSULE, CAPSULE_SHAPE_EXTENSION);

type Part = (parts: ColliderParts, part: number) => void;
type Matrix = number[][];

const GENERATION = 1, OWNER_INDEX = 3;
const KEEP_Z = false, IGNORE_Z = true;
const CLOSE_DIGITS = 9;

function capsule(x: number, y: number, z: number, axis: readonly number[], half: number, radius: number): Part {
    const length = Math.hypot(...axis);
    return (parts, part) => setCapsule(parts, part, x, y, z, axis[0] / length, axis[1] / length, axis[2] / length, half, radius);
}

function cuboid(x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number): Part {
    return (parts, part) => parts.setAabb(part, x - halfX, y - halfY, z - halfZ, x + halfX, y + halfY, z + halfZ);
}

function inverseInertia(shapes: Part[], mass: number, ignoreZ: boolean, origin: readonly number[] = [0, 0, 0]): number[] {
    const slots = new OwnerSlots(), parts = new ColliderParts();
    const slot = slots.acquire(makeEntityHandle(OWNER_INDEX, GENERATION));
    for (const shape of shapes) {
        const part = parts.add(slot);
        shape(parts, part);
        slots.include(slot, parts.bounds, part);
    }
    parts.groupByOwner(slots);
    const out = new Float64Array(INERTIA_STRIDE);
    writeCentreOffsetAndInverseInertia(parts, slots, slot, origin[0], origin[1], origin[2], mass, ignoreZ, new Float64Array(CENTRE_OFFSET_FLOATS), out, 0);
    return Array.from(out);
}

function solidCapsuleMoments(mass: number, radius: number, height: number): {axial: number, across: number} {
    const cylinderVolume = Math.PI * radius * radius * height, ballVolume = 4 / 3 * Math.PI * radius ** 3;
    const cylinder = mass * cylinderVolume / (cylinderVolume + ballVolume), ball = mass - cylinder;
    return {
        axial: cylinder * radius * radius / 2 + ball * 2 / 5 * radius * radius,
        across: cylinder * (height * height / 12 + radius * radius / 4) + ball * (2 / 5 * radius * radius + height * height / 4 + 3 / 8 * height * radius),
    };
}

function capsuleTensor(mass: number, radius: number, height: number, axis: readonly number[]): Matrix {
    const {axial, across} = solidCapsuleMoments(mass, radius, height), length = Math.hypot(...axis), a = axis.map(value => value / length);
    return [0, 1, 2].map(row => [0, 1, 2].map(column => (row === column ? across : 0) + (axial - across) * a[row] * a[column]));
}

function boxTensor(mass: number, halfX: number, halfY: number, halfZ: number): Matrix {
    return [[mass / 3 * (halfY * halfY + halfZ * halfZ), 0, 0], [0, mass / 3 * (halfX * halfX + halfZ * halfZ), 0], [0, 0, mass / 3 * (halfX * halfX + halfY * halfY)]];
}

function shifted(tensor: Matrix, mass: number, offset: readonly number[]): Matrix {
    const squared = offset.reduce((sum, value) => sum + value * value, 0);
    return tensor.map((row, r) => row.map((value, c) => value + mass * ((r === c ? squared : 0) - offset[r] * offset[c])));
}

function sum(a: Matrix, b: Matrix): Matrix {
    return a.map((row, r) => row.map((value, c) => value + b[r][c]));
}

function inverse(m: Matrix): number[] {
    const [[a, b, c], [d, e, f], [g, h, i]] = m;
    const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    return [
        (e * i - f * h) / determinant, (c * h - b * i) / determinant, (b * f - c * e) / determinant,
        (f * g - d * i) / determinant, (a * i - c * g) / determinant, (c * d - a * f) / determinant,
        (d * h - e * g) / determinant, (b * g - a * h) / determinant, (a * e - b * d) / determinant,
    ];
}

function expectClose(actual: readonly number[], expected: readonly number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], CLOSE_DIGITS));
}

describe("capsule inertia", () => {
    test("a capsule along y turns like a solid cylinder with a hemisphere on each end", () => {
        const mass = 3, radius = 0.4, half = 0.9, {axial, across} = solidCapsuleMoments(mass, radius, 2 * half);
        expectClose(inverseInertia([capsule(1, 2, 3, [0, 1, 0], half, radius)], mass, KEEP_Z, [1, 2, 3]), [1 / across, 0, 0, 0, 1 / axial, 0, 0, 0, 1 / across]);
    });

    test("a turned capsule inverts to its axis-aligned inverse turned onto its axis", () => {
        const mass = 2, radius = 0.3, half = 1.2, axis = [1, 2, 3];
        expectClose(inverseInertia([capsule(0, 0, 0, axis, half, radius)], mass, KEEP_Z), inverse(capsuleTensor(mass, radius, 2 * half, axis)));
    });

    test("a capsule and a box on one body split the mass by volume and both shift to their centre of mass", () => {
        const mass = 5, radius = 0.5, half = 1, box = [1, 0.5, 1];
        const capsuleVolume = Math.PI * radius * radius * 2 * half + 4 / 3 * Math.PI * radius ** 3, boxVolume = 8 * box[0] * box[1] * box[2];
        const capsuleMass = mass * capsuleVolume / (capsuleVolume + boxVolume), boxMass = mass - capsuleMass, centreY = (capsuleMass - 0.5 * boxMass) / mass;
        const expected = sum(shifted(capsuleTensor(capsuleMass, radius, 2 * half, [1, 0, 0]), capsuleMass, [0, 1 - centreY, 0]),
            shifted(boxTensor(boxMass, box[0], box[1], box[2]), boxMass, [0, -0.5 - centreY, 0]));
        expectClose(inverseInertia([capsule(0, 1, 0, [1, 0, 0], half, radius), cuboid(0, -0.5, 0, box[0], box[1], box[2])], mass, KEEP_Z), inverse(expected));
    });

    test("ignoring z weighs a capsule by its stadium and turns it about z with the solid capsule's moment across its axis", () => {
        const mass = 4, radius = 0.5, half = 1.5, box = [1, 0.25, 0.5];
        const stadium = 4 * radius * half + Math.PI * radius * radius, shadow = 4 * box[0] * box[1];
        const capsuleMass = mass * stadium / (stadium + shadow), boxMass = mass - capsuleMass, centreX = 2 * capsuleMass / mass;
        const zz = solidCapsuleMoments(capsuleMass, radius, 2 * half).across + capsuleMass * (2 - centreX) ** 2 + boxMass * centreX ** 2 + boxMass / 3 * (box[0] * box[0] + box[1] * box[1]);
        const inverseZz = inverseInertia([capsule(2, 0, 0, [0, 1, 0], half, radius), cuboid(0, 0, 0, box[0], box[1], box[2])], mass, IGNORE_Z);
        const expected = new Array<number>(INERTIA_STRIDE).fill(0);
        expected[INERTIA_ZZ] = 1 / zz;
        expectClose(inverseZz, expected);
    });

    test("weights are the capsule's volume, or its stadium's area ignoring z", () => {
        const parts = new ColliderParts(), radius = 0.5, half = 2;
        setCapsule(parts, 0, 0, 0, 0, 1, 0, 0, half, radius);
        expect(capsuleWeight(parts, 0, KEEP_Z)).toBeCloseTo(Math.PI * radius * radius * 2 * half + 4 / 3 * Math.PI * radius ** 3, CLOSE_DIGITS);
        expect(capsuleWeight(parts, 0, IGNORE_Z)).toBeCloseTo(2 * radius * 2 * half + Math.PI * radius * radius, CLOSE_DIGITS);
    });

    test("a capsule with no radius turns like a thin rod, and ones with no size add only their offsets", () => {
        const mass = 3, half = 2;
        const rod = inverseInertia([capsule(0, 0, 0, [1, 0, 0], half, 0)], mass, IGNORE_Z);
        expect(rod[INERTIA_ZZ]).toBeCloseTo(3 / (mass * half * half), CLOSE_DIGITS);
        const point = inverseInertia([capsule(2, 0, 0, [0, 1, 0], 0, 0), capsule(-2, 0, 0, [0, 1, 0], 0, 0)], mass, IGNORE_Z);
        expect(point[INERTIA_ZZ]).toBeCloseTo(1 / (mass * 4), CLOSE_DIGITS);
    });
});
