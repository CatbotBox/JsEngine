import {describe, expect, test} from "../../testing/harness";
import {makeEntityHandle} from "../../core/entity";
import {ColliderParts} from "../colliderParts";
import {OwnerSlots} from "../ownerSlots";
import {BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_STRIDE, writeAlignedBox, writeAxis} from "../shapes/box";
import {SHAPE_BOX} from "../shapeRecords";
import {CENTRE_OFFSET_FLOATS, INERTIA_STRIDE, INERTIA_ZZ, writeCentreOffsetAndInverseInertia} from "./bodyInertia";

type Part = (parts: ColliderParts, part: number) => void;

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

function expectClose(actual: number[], expected: number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, k) => expect(value).toBeCloseTo(expected[k], CLOSE_DIGITS));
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

    test("a unit cube of mass 1 has inertia one sixth, so its inverse is six", () => {
        expectClose(inverseInertia([cuboid(0, 0, 0, 0.5, 0.5, 0.5)], 1, KEEP_Z), diagonal(6, 6, 6));
    });

    test("a solid sphere has inertia two fifths of m r squared", () => {
        expectClose(inverseInertia([sphere(1, 2, 3, 1)], 5, KEEP_Z, [1, 2, 3]), diagonal(0.5, 0.5, 0.5));
    });

    test("two spheres either side of the origin add their offsets by the parallel axis theorem", () => {
        const across = 2 / 5 * 0.25 * 2, around = across + 2;
        expectClose(inverseInertia([sphere(-1, 0, 0, 0.5), sphere(1, 0, 0, 0.5)], 2, KEEP_Z), diagonal(1 / across, 1 / around, 1 / around));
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

    test("a compound body splits its mass by part volume", () => {
        const big = 8 / 3 * (1 + 1), small = 1 / 3 * (0.25 + 0.25);
        expectClose(inverseInertia([cuboid(0, 0, 0, 1, 1, 1), cuboid(0, 0, 0, 0.5, 0.5, 0.5)], 9, KEEP_Z), diagonal(1 / (big + small), 1 / (big + small), 1 / (big + small)));
    });

    test("ignoring z writes only the z entry, split by covered area", () => {
        const perPart = 1 / 3 * (1 + 1) + 4;
        const inverse = inverseInertia([cuboid(2, 0, 0, 1, 1, 0.1), cuboid(-2, 0, 0, 1, 1, 1)], 2, IGNORE_Z);
        const expected = new Array<number>(INERTIA_STRIDE).fill(0);
        expected[INERTIA_ZZ] = 1 / (2 * perPart);
        expectClose(inverse, expected);
        expect(inverse.filter((_, k) => k !== INERTIA_ZZ).every(value => Object.is(value, 0))).toBe(true);
    });

    test("a z-aligned rectangle ignoring z turns about z by the rectangle's polar moment", () => {
        const inverse = inverseInertia([cuboid(0, 0, 0, 1, 0.5, 0)], 3, IGNORE_Z);
        expect(inverse[INERTIA_ZZ]).toBeCloseTo(1 / (3 / 3 * (1 + 0.25)), CLOSE_DIGITS);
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
