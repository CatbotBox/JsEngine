import {describe, expect, test} from "../../testing/harness";
import {expectClose} from "../../testing/physicsShapeChecks";
import {BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_STRIDE, writeAlignedBox, writeAxis} from "../shapes/box";
import {SHAPE_BOX, ShapeRecords} from "../shapeRecords";
import {SPHERE_FEATURE} from "./contactFeatures";
import {ContactManifolds, NO_MANIFOLD} from "./contactManifolds";
import {collideSphereBoxInto, collideSpheresInto, SPHERE_AS_B} from "./sphereContacts";

const ONE = 1, FIRST = 0;
const CLOSE_DIGITS = 9;
const IGNORE_Z = true, KEEP_Z = false;
const TURN_RADIANS = Math.PI / 6;

function sphere(x: number, y: number, z: number, radius: number): ShapeRecords {
    const records = new ShapeRecords(ONE);
    records.setSphere(FIRST, x, y, z, radius);
    return records;
}

function aabb(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): ShapeRecords {
    const records = new ShapeRecords(ONE);
    records.setAabb(FIRST, minX, minY, minZ, maxX, maxY, maxZ);
    return records;
}

function boxTurnedAboutZ(x: number, y: number, z: number, halfX: number, halfY: number, halfZ: number, radians: number): ShapeRecords {
    const records = new ShapeRecords(ONE), c = Math.cos(radians), s = Math.sin(radians);
    records.kind[FIRST] = SHAPE_BOX;
    writeAlignedBox(records.boxes, FIRST * BOX_STRIDE, x, y, z, halfX, halfY, halfZ);
    writeAxis(records.boxes, BOX_AXIS_0, c, s, 0);
    writeAxis(records.boxes, BOX_AXIS_1, -s, c, 0);
    writeAxis(records.boxes, BOX_AXIS_2, 0, 0, 1);
    return records;
}

interface Contact {
    normal: number[];
    point: number[];
    depth: number;
    feature: number;
    points: number;
}

function only(out: ContactManifolds, manifold: number): Contact {
    const point = out.firstPoint[manifold];
    return {
        normal: [out.normalX[manifold], out.normalY[manifold], out.normalZ[manifold]],
        point: [out.pointX[point], out.pointY[point], out.pointZ[point]],
        depth: out.depth[point],
        feature: out.feature[point],
        points: out.pointCount[manifold],
    };
}

function sphereBox(spheres: ShapeRecords, boxes: ShapeRecords, order: number, ignoreZ: boolean): Contact | undefined {
    const out = new ContactManifolds();
    const manifold = collideSphereBoxInto(out, spheres, FIRST, boxes, FIRST, order, ignoreZ);
    return manifold === NO_MANIFOLD ? undefined : only(out, manifold);
}

describe("collideSpheresInto", () => {
    test("unequal radii put the point midway between the two surface points", () => {
        const out = new ContactManifolds();
        const contact = only(out, collideSpheresInto(out, sphere(0, 0, 0, 2), FIRST, sphere(1.5, 2, 0, 1), FIRST, KEEP_Z));
        expectClose(contact.normal, [0.6, 0.8, 0]);
        expectClose(contact.point, [1.05, 1.4, 0]);
        expect([contact.points, contact.feature]).toEqual([1, SPHERE_FEATURE]);
        expect(contact.depth).toBeCloseTo(0.5, CLOSE_DIGITS);
    });

    test("coincident centres push along +y", () => {
        const out = new ContactManifolds();
        const contact = only(out, collideSpheresInto(out, sphere(1, 2, 3, 1), FIRST, sphere(1, 2, 3, 0.5), FIRST, KEEP_Z));
        expect(contact.normal).toEqual([0, 1, 0]);
        expect(contact.depth).toBe(1.5);
    });

    test("spheres exactly touching give a zero-depth contact, apart give none", () => {
        const out = new ContactManifolds();
        const touching = collideSpheresInto(out, sphere(0, 0, 0, 1), FIRST, sphere(2, 0, 0, 1), FIRST, KEEP_Z);
        expect(only(out, touching).depth).toBe(0);
        expect(collideSpheresInto(out, sphere(0, 0, 0, 1), FIRST, sphere(2.001, 0, 0, 1), FIRST, KEEP_Z)).toBe(NO_MANIFOLD);
        expect(out.count).toBe(1);
    });

});

describe("collideSphereBoxInto", () => {
    const unitBox = aabb(-1, -1, -1, 1, 1, 1);

    test("a sphere outside a face touches the closest point, normal from box to sphere", () => {
        const contact = sphereBox(sphere(1.5, 0.2, 0, 1), unitBox, SPHERE_AS_B, KEEP_Z)!;
        expectClose(contact.normal, [1, 0, 0]);
        expect(contact.depth).toBeCloseTo(0.5, CLOSE_DIGITS);
        expectClose(contact.point, [0.75, 0.2, 0]);
    });

    test("a sphere by a corner pushes along the corner diagonal", () => {
        const contact = sphereBox(sphere(1.5, 1.5, 1.5, 1), unitBox, SPHERE_AS_B, KEEP_Z)!;
        const diagonal = 1 / Math.sqrt(3), gap = Math.sqrt(0.75);
        expectClose(contact.normal, [diagonal, diagonal, diagonal]);
        expect(contact.depth).toBeCloseTo(1 - gap, CLOSE_DIGITS);
    });

    test("a centre inside exits through the nearest face", () => {
        const contact = sphereBox(sphere(0.2, -0.7, 0.1, 0.5), unitBox, SPHERE_AS_B, KEEP_Z)!;
        expectClose(contact.normal, [0, -1, 0]);
        expect(contact.depth).toBeCloseTo(0.3 + 0.5, CLOSE_DIGITS);
        expectClose(contact.point, [0.2, -0.7 - (0.3 - 0.5) / 2, 0.1]);
    });

    test("a turned box is measured along its own axes", () => {
        const boxes = boxTurnedAboutZ(0, 0, 0, 1, 1, 1, TURN_RADIANS);
        const c = Math.cos(TURN_RADIANS), s = Math.sin(TURN_RADIANS);
        const contact = sphereBox(sphere(1.2 * c, 1.2 * s, 0, 0.5), boxes, SPHERE_AS_B, KEEP_Z)!;
        expectClose(contact.normal, [c, s, 0]);
        expect(contact.depth).toBeCloseTo(0.3, CLOSE_DIGITS);
    });

    test("ignoring z, a sphere inside a flat box exits through an xy face", () => {
        const flat = aabb(-1, -0.6, 0, 1, 0.6, 0), inside = sphere(0.1, 0.5, 0, 0.2);
        const planar = sphereBox(inside, flat, SPHERE_AS_B, IGNORE_Z)!;
        expect(planar.normal).toEqual([0, 1, 0]);
        expect(planar.depth).toBeCloseTo(0.1 + 0.2, CLOSE_DIGITS);
        expect(planar.point[2]).toBe(0);
        expectClose(sphereBox(inside, flat, SPHERE_AS_B, KEEP_Z)!.normal, [0, 0, 1]);
    });

});
