import {describe, expect, test} from "../../testing/harness";
import {expectClose} from "../../testing/physicsShapeChecks";
import {makeEntityHandle} from "../../core/entity";
import {CAPSULE_SHAPE_EXTENSION} from "../capsuleShapeExtension";
import {ColliderParts} from "../colliderParts";
import {OwnerSlots} from "../ownerSlots";
import {BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_STRIDE, writeAlignedBox, writeAxis} from "../shapes/box";
import {setCapsule, SHAPE_CAPSULE} from "../shapes/capsule";
import {installShapeExtension} from "../shapeExtensions";
import {SHAPE_BOX} from "../shapeRecords";
import {CENTRE_OFFSET_FLOATS, INERTIA_STRIDE, INERTIA_ZZ, writeCentreOffsetAndInverseInertia} from "./bodyInertia";

installShapeExtension(SHAPE_CAPSULE, CAPSULE_SHAPE_EXTENSION);

type Part = (parts: ColliderParts, part: number) => void;
type Matrix = number[][];

const GENERATION = 1;
const OWNER_INDEX = 7;
const KEEP_Z = false, IGNORE_Z = true;
const CLOSE_DIGITS = 9;
const OUT_OFFSET = INERTIA_STRIDE;

function sphere(x: number, y: number, z: number, radius: number): Part {
    return (parts, part) => parts.setSphere(part, x, y, z, radius);
}

function cuboid(x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number): Part {
    return (parts, part) => parts.setAabb(part, x - halfX, y - halfY, z - halfZ, x + halfX, y + halfY, z + halfZ);
}

function turnedBox(columns: number[][], halfX: number, halfY: number, halfZ: number): Part {
    return (parts, part) => {
        const offset = part * BOX_STRIDE;
        parts.setAabb(part, -halfX, -halfY, -halfZ, halfX, halfY, halfZ);
        parts.kind[part] = SHAPE_BOX;
        writeAlignedBox(parts.boxes, offset, 0, 0, 0, halfX, halfY, halfZ);
        [BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2].forEach((axis, k) => writeAxis(parts.boxes, offset + axis, columns[k][0], columns[k][1], columns[k][2]));
    };
}

function centreOffsetAndInverseInertia(shapes: Part[], mass: number, ignoreZ: boolean, origin: number[] = [0, 0, 0]): {offset: number[], inverse: number[]} {
    const slots = new OwnerSlots(), parts = new ColliderParts();
    slots.acquire(makeEntityHandle(OWNER_INDEX - 1, GENERATION));
    const slot = slots.acquire(makeEntityHandle(OWNER_INDEX, GENERATION));
    for (const shape of shapes) {
        const part = parts.add(slot);
        shape(parts, part);
        slots.include(slot, parts.bounds, part);
    }
    parts.groupByOwner(slots);
    const out = new Float64Array(OUT_OFFSET + INERTIA_STRIDE).fill(Number.NaN), offset = new Float64Array(CENTRE_OFFSET_FLOATS).fill(Number.NaN);
    writeCentreOffsetAndInverseInertia(parts, slots, slot, origin[0], origin[1], origin[2], mass, ignoreZ, offset, out, OUT_OFFSET);
    expect(Number.isNaN(out[OUT_OFFSET - 1])).toBe(true);
    return {offset: Array.from(offset), inverse: Array.from(out.subarray(OUT_OFFSET))};
}

function inverseInertia(shapes: Part[], mass: number, ignoreZ: boolean, origin: number[] = [0, 0, 0]): number[] {
    return centreOffsetAndInverseInertia(shapes, mass, ignoreZ, origin).inverse;
}

function diagonal(xx: number, yy: number, zz: number): number[] {
    return [xx, 0, 0, 0, yy, 0, 0, 0, zz];
}

function rotationColumns(axisX: number, axisY: number, axisZ: number, radians: number): number[][] {
    const length = Math.hypot(axisX, axisY, axisZ), x = axisX / length, y = axisY / length, z = axisZ / length;
    const c = Math.cos(radians), s = Math.sin(radians), t = 1 - c;
    return [
        [t * x * x + c, t * x * y + s * z, t * x * z - s * y],
        [t * x * y - s * z, t * y * y + c, t * y * z + s * x],
        [t * x * z + s * y, t * y * z - s * x, t * z * z + c],
    ];
}

describe("writeCentreOffsetAndInverseInertia", () => {
    test("an unequal dumbbell off the origin is centred at its mass-weighted centre and turns about it", () => {
        const origin = [0.5, -1, 2], big = sphere(origin[0] + 1, origin[1] + 1, origin[2], 1), small = sphere(origin[0] - 2, origin[1] + 1, origin[2], 0.5);
        const {offset, inverse} = centreOffsetAndInverseInertia([big, small], 9, KEEP_Z, origin);
        const own = 2 / 5 * 8 * 1 + 2 / 5 * 1 * 0.25, across = own + 8 * (1 / 3) ** 2 + 1 * (8 / 3) ** 2;
        expectClose(offset, [2 / 3, 1, 0]);
        expectClose(inverse, diagonal(1 / own, 1 / across, 1 / across));
    });

    test("a single part centred on the origin has a centre offset of exactly zero", () => {
        const origin = [1.25, -2.5, 0.75];
        const {offset} = centreOffsetAndInverseInertia([cuboid(origin[0], origin[1], origin[2], 0.5, 1, 1.5)], 3, KEEP_Z, origin);
        expect(offset.every(value => value === 0)).toBe(true);
    });

    test("ignoring z the centre is weighted by covered area and its z offset stays zero", () => {
        const {offset, inverse} = centreOffsetAndInverseInertia([cuboid(3, 0, 5, 1, 1, 0.1), cuboid(-1, 0, -5, 2, 1, 1)], 3, IGNORE_Z);
        const zz = 1 / 3 * 2 + 2 / 3 * 5 + 1 * (8 / 3) ** 2 + 2 * (4 / 3) ** 2;
        expectClose(offset, [1 / 3, 0, 0]);
        expect(offset[2]).toBe(0);
        expect(inverse[INERTIA_ZZ]).toBeCloseTo(1 / zz, CLOSE_DIGITS);
    });

    test("a turned box inverts to R times its own inverse times R transposed", () => {
        const columns = rotationColumns(1, 2, 3, 0.7), half = [0.5, 1, 1.5], mass = 2;
        const moments = [0, 1, 2].map(k => mass / 3 * half.reduce((sum, h, j) => j === k ? sum : sum + h * h, 0));
        const expected = Array.from({length: INERTIA_STRIDE}, (_, entry) => {
            const row = Math.floor(entry / 3), column = entry % 3;
            return columns.reduce((sum, axis, k) => sum + axis[row] * axis[column] / moments[k], 0);
        });
        expectClose(inverseInertia([turnedBox(columns, half[0], half[1], half[2])], mass, KEEP_Z), expected);
    });

    test("a cube and a ball on one body split its mass by volume, or by covered area ignoring z", () => {
        const shapes = [cuboid(0, 0, 0, 1, 1, 1), sphere(0, 0, 0, 1)];
        const volumes = [8, 4 / 3 * Math.PI], solid = 2 / 3 * volumes[0] + 2 / 5 * volumes[1], areas = [4, Math.PI], flat = 2 / 3 * areas[0] + 2 / 5 * areas[1];
        expectClose(inverseInertia(shapes, volumes[0] + volumes[1], KEEP_Z), diagonal(1 / solid, 1 / solid, 1 / solid));
        expectClose(inverseInertia(shapes, areas[0] + areas[1], IGNORE_Z), diagonal(0, 0, 1 / flat));
    });

    test("ignoring z writes only the z entry, split by covered area", () => {
        const perPart = 1 / 3 * (1 + 1) + 4;
        const inverse = inverseInertia([cuboid(2, 0, 0, 1, 1, 0.1), cuboid(-2, 0, 0, 1, 1, 1)], 2, IGNORE_Z);
        const expected = new Array<number>(INERTIA_STRIDE).fill(0);
        expected[INERTIA_ZZ] = 1 / (2 * perPart);
        expectClose(inverse, expected);
        expect(inverse.filter((_, k) => k !== INERTIA_ZZ).every(value => Object.is(value, 0))).toBe(true);
    });

    test("parts with no volume split the mass equally", () => {
        const first = diagonal(4 / 3, 1 / 3, 5 / 3), second = diagonal(1 / 3, 4 / 3, 5 / 3);
        const summed = first.map((value, k) => value + second[k]);
        expectClose(inverseInertia([cuboid(0, 0, 0, 1, 2, 0), cuboid(0, 0, 0, 2, 1, 0)], 2, KEEP_Z), diagonal(1 / summed[0], 1 / summed[4], 1 / summed[8]));
    });

    test("a singular tensor locks rotation with all zeros", () => {
        const zeros = new Array<number>(INERTIA_STRIDE).fill(0);
        expect(inverseInertia([sphere(0, 0, 0, 0)], 1, KEEP_Z)).toEqual(zeros);
        expect(inverseInertia([sphere(3, 0, 0, 0)], 1, KEEP_Z)).toEqual(zeros);
        expect(inverseInertia([sphere(0, 0, 4, 0)], 1, IGNORE_Z)).toEqual(zeros);
        expect(inverseInertia([], 1, KEEP_Z)).toEqual(zeros);
    });
});

function capsule(x: number, y: number, z: number, axis: readonly number[], half: number, radius: number): Part {
    const length = Math.hypot(...axis);
    return (parts, part) => setCapsule(parts, part, x, y, z, axis[0] / length, axis[1] / length, axis[2] / length, half, radius);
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

describe("capsule inertia", () => {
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

    test("a capsule with no radius turns like a thin rod, and ones with no size add only their offsets", () => {
        const mass = 3, half = 2;
        const rod = inverseInertia([capsule(0, 0, 0, [1, 0, 0], half, 0)], mass, IGNORE_Z);
        expect(rod[INERTIA_ZZ]).toBeCloseTo(3 / (mass * half * half), CLOSE_DIGITS);
        const point = inverseInertia([capsule(2, 0, 0, [0, 1, 0], 0, 0), capsule(-2, 0, 0, [0, 1, 0], 0, 0)], mass, IGNORE_Z);
        expect(point[INERTIA_ZZ]).toBeCloseTo(1 / (mass * 4), CLOSE_DIGITS);
    });
});
