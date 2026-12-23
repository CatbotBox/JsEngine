import {describe, expect, test} from "@jsengine/engine/testing";
import {Mesh} from "@jsengine/engine/rendering/3d";
import {PartAssembler} from "./partAssembler";
import type {Point} from "./partAssembler";

const FLAT_TRIANGLE = "o Part\nv 0 0 0\nv 0 0 1\nv 1 0 0\nvn 0 1 0\nf 1//1 2//1 3//1\n";
const DIGITS = 5;
const HALF_TURN_RAD = Math.PI;
const QUARTER_TURN_RAD = Math.PI / 2;

function cornersOf(mesh: Mesh): Point[] {
    return Array.from({length: mesh.triangleCount * 3}, (_, corner) => {
        const start = mesh.triangles.raw[corner] * 3;
        return [mesh.vertices.raw[start], mesh.vertices.raw[start + 1], mesh.vertices.raw[start + 2]];
    });
}

function expectPoint(actual: Point, expected: Point): void {
    actual.forEach((value, axis) => expect(value).toBeCloseTo(expected[axis], DIGITS));
}

describe("PartAssembler", () => {
    const part = Mesh.parseObj(FLAT_TRIANGLE);

    test("stretches a part, turns it, then moves it", () => {
        const corners = cornersOf(new PartAssembler().add(part, {at: [10, 1, 0], stretch: [2, 1, 3], turnRad: QUARTER_TURN_RAD}).build());
        expectPoint(corners[0], [10, 1, 0]);
        expectPoint(corners[1], [13, 1, 0]);
        expectPoint(corners[2], [10, 1, -2]);
    });

    test("undoes the scale of the entity that wears the mesh", () => {
        const corners = cornersOf(new PartAssembler([2, 4, 0.5]).add(part, {at: [1, 1, 1]}).build());
        expectPoint(corners[0], [0.5, 0.25, 2]);
        expectPoint(corners[2], [1, 0.25, 2]);
    });

    test("keeps one copy of a material that several parts share", () => {
        const built = new PartAssembler().add(part, {at: [0, 0, 0]}, {at: [1, 0, 0], turnRad: HALF_TURN_RAD}).build();
        expect(built.materials.length).toBe(1);
        expect(built.triangleCount).toBe(2);
    });

    test("leaves out a part that is missing", () => {
        expect(new PartAssembler().add(undefined, {at: [0, 0, 0]}).build().triangleCount).toBe(0);
    });
});
