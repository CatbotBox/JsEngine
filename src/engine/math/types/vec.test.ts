import {describe, expect, test} from "../../testing/harness";
import {asFloat32Array, fromFloat32Array, Vec, Vec3} from "./vec";
import {Dice} from "../../testing/dice";
import {AABB, AABB_STRIDE} from "../../datatypes/aabb";
import {LocalToWorld} from "../../translation/localToWorld";
import {Quaternions} from "../quaternions";
import {RenderBounds} from "../../rendering/renderBounds";

describe("Vec", () => {
    test("accessors round-trip", () => {
        const v = Vec.alloc4(1, 2, 3, 4);
        expect([Vec.x(v), Vec.y(v), Vec.z(v), Vec.w(v)]).toEqual([1, 2, 3, 4]);
        Vec.setX(v, 9);
        Vec.set(v, 3, 8);
        expect([Vec.get(v, 0), Vec.w(v), Vec.size(v)]).toEqual([9, 8, 4]);
    });

    test("arithmetic writes into out and allocates nothing", () => {
        const a = Vec.alloc3(1, 2, 3);
        const b = Vec.alloc3(10, 20, 30);
        const out = Vec.alloc3();

        expect(Vec.addInto(out, a, b)).toBe(out);
        expect(Vec.toArray(out)).toEqual([11, 22, 33]);
        expect(Vec.toArray(a)).toEqual([1, 2, 3]);

        Vec.subInto(out, b, a);
        expect(Vec.toArray(out)).toEqual([9, 18, 27]);
        Vec.mulInto(out, a, b);
        expect(Vec.toArray(out)).toEqual([10, 40, 90]);
        Vec.scaleInto(out, a, 2);
        expect(Vec.toArray(out)).toEqual([2, 4, 6]);
        const low = Vec.alloc3(1, 9, 3), high = Vec.alloc3(4, 2, 3);
        expect(Vec.toArray(Vec.minInto(out, low, high))).toEqual([1, 2, 3]);
        expect(Vec.toArray(Vec.maxInto(out, low, high))).toEqual([4, 9, 3]);
        expect(Vec.toArray(Vec.fill(out, 7))).toEqual([7, 7, 7]);
    });

    test("out may alias an input", () => {
        const a = Vec.alloc3(1, 2, 3);
        Vec.addInto(a, a, a);
        expect(Vec.toArray(a)).toEqual([2, 4, 6]);

        const x = Vec.alloc3(1, 0, 0);
        const y = Vec.alloc3(0, 1, 0);
        Vec.crossInto(x, x, y);
        expect(Vec.toArray(x)).toEqual([0, 0, 1]);
    });

    test("dot, length and normalize", () => {
        const a = Vec.alloc3(3, 4, 0);
        expect(Vec.dot(a, a)).toBe(25);
        expect(Vec.length(a)).toBe(5);
        expect(Vec.lengthSquared(a)).toBe(25);

        const n = Vec.normalizeInto(Vec.alloc3(), a);
        expect(Vec.length(n)).toBeCloseTo(1);
        expect(Vec.toArray(Vec.normalizeInto(Vec.alloc3(), Vec.alloc3()))).toEqual([0, 0, 0]);
    });

    test("fromFloat32Array aliases rather than copies", () => {
        const raw = new Float32Array([1, 2, 3]);
        const v = fromFloat32Array<3>(raw);
        Vec.setX(v, 42);
        expect(raw[0]).toBe(42);
    });

    test("equals compares by value", () => {
        expect(Vec.equals(Vec.alloc3(1, 2, 3), Vec.alloc3(1, 2, 3))).toBe(true);
        expect(Vec.equals(Vec.alloc3(1, 2, 3), Vec.alloc3(1, 2, 4))).toBe(false);
    });
});

describe("RenderBounds", () => {
    test("its floats are the minimum corner, then the maximum corner", () => {
        const bounds = new RenderBounds();
        bounds.xMin = 1;
        bounds.yMin = 2;
        bounds.zMin = 3;
        bounds.xMax = 4;
        bounds.yMax = 5;
        bounds.zMax = 6;
        const floats = new Float32Array(AABB_STRIDE);
        bounds.writeF32(floats, 0);
        expect([...floats]).toEqual([1, 2, 3, 4, 5, 6]);
        expect(AABB.equals(bounds.bounds, AABB.of(1, 2, 3, 4, 5, 6))).toBe(true);

        bounds.min = Vec.alloc3(-1, -2, -3);
        bounds.max = Vec.alloc3(7, 8, 9);
        expect([bounds.xMin, bounds.yMin, bounds.zMin, bounds.xMax, bounds.yMax, bounds.zMax]).toEqual([-1, -2, -3, 7, 8, 9]);
        expect([Vec.toArray(bounds.min), Vec.toArray(bounds.max)]).toEqual([[-1, -2, -3], [7, 8, 9]]);
    });
});

describe("LocalToWorld after the Vec rework", () => {
    test("TRS round-trips through decomposition", () => {
        const l2w = new LocalToWorld();
        const p = Vec.alloc3(3, -4, 5);
        const q = Quaternions.eulerToQuat(Vec.alloc3(30, 45, 60), "ZYX", {deg: true});
        const s = Vec.alloc3(2, 2, 2);

        l2w.setTRS(p, q, s);

        expect(Vec.toArray(l2w.position)).toEqual([3, -4, 5]);
        const scale = l2w.scale;
        expect(Vec.x(scale)).toBeCloseTo(2, 4);
        expect(Vec.y(scale)).toBeCloseTo(2, 4);
        expect(Vec.z(scale)).toBeCloseTo(2, 4);

        const rebuilt = LocalToWorld.fromTRS(Vec.alloc<16>(16), l2w.position, l2w.rotation, l2w.scale);
        const a = asFloat32Array(rebuilt), b = asFloat32Array(l2w.matrix);
        for (let i = 0; i < 16; i++) expect(a[i]).toBeCloseTo(b[i], 3);
    });

    test("position is a live view into the matrix", () => {
        const l2w = new LocalToWorld();
        Vec.setX(l2w.position, 7);
        expect(asFloat32Array(l2w.matrix)[12]).toBe(7);
    });

    test("scaleInto and rotationInto allocate nothing and match the getters", () => {
        const l2w = new LocalToWorld();
        l2w.setTRS(Vec.alloc3(1, 2, 3), Vec.alloc4(0, 0, 0, 1), Vec.alloc3(1, 2, 3));

        const s = Vec.alloc3();
        expect(l2w.decomposeScaleInto(s)).toBe(s);
        expect(Vec.toArray(s)).toEqual(Vec.toArray(l2w.scale));

        const r = Vec.alloc4();
        expect(l2w.rotationInto(r)).toBe(r);
        expect(Vec.toArray(r)).toEqual(Vec.toArray(l2w.rotation));
    });

    test("identity and mul", () => {
        const i = LocalToWorld.identity();
        const m = LocalToWorld.fromTRS(Vec.alloc<16>(16), Vec.alloc3(1, 2, 3), Vec.alloc4(0, 0, 0, 1), Vec.alloc3(1, 1, 1));
        const out = LocalToWorld.mul(i, m, Vec.alloc<16>(16));
        expect(Vec.toArray(out)).toEqual(Vec.toArray(m));

        const l2w = new LocalToWorld();
        l2w.setTRS(Vec.alloc3(0, 0, 0), Vec.alloc4(0, 0, 0, 1), Vec.alloc3(2, 2, 2));
        l2w.mul(m);
        expect(Vec.toArray(l2w.matrix)).toEqual(Vec.toArray(LocalToWorld.fromTRS(Vec.alloc<16>(16), Vec.alloc3(1, 2, 3), Vec.alloc4(0, 0, 0, 1), Vec.alloc3(2, 2, 2))));
    });

    test("mul and mulAt multiply any two matrices, also into one of them and inside one packed array", () => {
        const dice = new Dice(5), random = () => Array.from({length: 16}, () => dice.signedUpTo(9));
        const a = random(), b = random();
        const product = Array.from({length: 16}, (_, at) => {
            const row = at % 4, column = at - row;
            return [0, 1, 2, 3].reduce((sum, i) => sum + a[i * 4 + row] * b[column + i], 0);
        });
        const left = Vec.of<16>(a), right = Vec.of<16>(b);
        expect(Vec.toArray(LocalToWorld.mul(left, right))).toEqual(product);
        expect(Vec.toArray(LocalToWorld.mul(left, right, right))).toEqual(product);

        const packed = new Float32Array([...a, ...b, ...a]);
        LocalToWorld.mulAt(packed, 0, packed, 16, packed, 32);
        expect([...packed]).toEqual([...a, ...b, ...product]);
    });

    test("transformPoint turns, scales and moves; transformDirection does not move", () => {
        const quarterTurnAboutZ = Quaternions.qFromAxisAngle(Vec.alloc3(0, 0, 1), Math.PI / 2);
        const m = LocalToWorld.fromTRS(Vec.alloc<16>(16), Vec.alloc3(10, 20, 30), quarterTurnAboutZ, Vec.alloc3(2, 3, 4));
        const out: Vec3 = Vec.alloc3();
        const expectOut = (expected: readonly number[]) => expected.forEach((value, axis) => expect(Vec.get(out, axis)).toBeCloseTo(value, 4));

        expect(LocalToWorld.transformPoint(m, Vec.alloc3(1, 2, 3), out)).toBe(out);
        expectOut([4, 22, 42]);
        expect(LocalToWorld.transformDirection(m, Vec.alloc3(1, 2, 3), out)).toBe(out);
        expectOut([-6, 2, 12]);
    });

    test("invertAffine undoes the transform", () => {
        const m = LocalToWorld.fromTRS(Vec.alloc<16>(16), Vec.alloc3(5, -2, 1), Vec.alloc4(0, 0, 0, 1), Vec.alloc3(2, 2, 2));
        const round = Vec.toArray(LocalToWorld.mul(LocalToWorld.invertAffine(m), m)), identity = Vec.toArray(LocalToWorld.identity());
        for (let i = 0; i < identity.length; i++) expect(round[i]).toBeCloseTo(identity[i], 4);
    });
});

describe("Quaternions", () => {
    test("qMulInto allocates nothing and composes", () => {
        const a = Quaternions.eulerToQuat(Vec.alloc3(0, 0, 90), "ZYX", {deg: true});
        const out = Vec.alloc4();
        expect(Quaternions.qMulInto(out, a, a)).toBe(out);
        expect(Vec.w(out)).toBeCloseTo(0, 5);
    });

    test("the shared scratch does not corrupt repeated calls", () => {
        const first = Vec.clone(Quaternions.eulerToQuat(Vec.alloc3(10, 20, 30), "ZYX", {deg: true}));
        Quaternions.eulerToQuat(Vec.alloc3(90, 0, 45), "XYZ", {deg: true});
        const again = Quaternions.eulerToQuat(Vec.alloc3(10, 20, 30), "ZYX", {deg: true});
        expect(Vec.toArray(again)).toEqual(Vec.toArray(first));
    });
});
