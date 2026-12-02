import {describe, expect, test} from "../testing/harness";
import {EaseCurve} from "./easeCurve";
import type {EaseCurveKey} from "./easeCurve";
import {HALF} from "../math/units";

const DIGITS = 12;
const QUARTER = 0.25;
const THREE_QUARTERS = 0.75;
const SMOOTHSTEP_AT_QUARTER = 0.15625;
const CONSTANT_VALUE = 0.7;
const OVERSHOOT_VALUE = 1.2;
const OVERSHOOT_TIME = 0.6;
const LATE_START_TIME = 0.2;
const EARLY_END_TIME = 0.8;

function key(time: number, value: number, inTangent = 0, outTangent = 0): EaseCurveKey {
    return {time, value, inTangent, outTangent};
}

describe("EaseCurve", () => {
    test("one key is constant everywhere", () => {
        const curve = new EaseCurve([key(HALF, CONSTANT_VALUE, 3, -3)]);
        expect([-1, 0, QUARTER, HALF, 1, 2].map(t => curve.evaluate(t))).toEqual([CONSTANT_VALUE, CONSTANT_VALUE, CONSTANT_VALUE, CONSTANT_VALUE, CONSTANT_VALUE, CONSTANT_VALUE]);
    });

    test("two keys with unit tangents are linear", () => {
        const curve = new EaseCurve([key(0, 0, 0, 1), key(1, 1, 1, 0)]);
        for (const t of [QUARTER, HALF, THREE_QUARTERS]) expect(curve.evaluate(t)).toBeCloseTo(t, DIGITS);
    });

    test("two keys with zero tangents are smoothstep", () => {
        const curve = new EaseCurve([key(0, 0), key(1, 1)]);
        expect(curve.evaluate(HALF)).toBeCloseTo(HALF, DIGITS);
        expect(curve.evaluate(QUARTER)).toBeCloseTo(SMOOTHSTEP_AT_QUARTER, DIGITS);
    });

    test("a key's time gives exactly its value, also an interior key", () => {
        const curve = new EaseCurve([key(0, 0, 0, 2), key(HALF, 1, 0.3, -0.7), key(1, 0, -2, 0)]);
        expect([curve.evaluate(0), curve.evaluate(HALF), curve.evaluate(1)]).toEqual([0, 1, 0]);
    });

    test("before the first key and after the last the curve holds their values", () => {
        const curve = new EaseCurve([key(LATE_START_TIME, 0.1, 5, 5), key(EARLY_END_TIME, 0.9, 5, 5)]);
        expect([curve.evaluate(0), curve.evaluate(-1), curve.evaluate(1), curve.evaluate(2)]).toEqual([0.1, 0.1, 0.9, 0.9]);
    });

    test("an overshooting middle key takes the curve above 1", () => {
        const curve = new EaseCurve([key(0, 0, 0, 2), key(OVERSHOOT_TIME, OVERSHOOT_VALUE), key(1, 1)]);
        expect(curve.evaluate(OVERSHOOT_TIME)).toBe(OVERSHOOT_VALUE);
        expect(curve.evaluate(0.7)).toBeGreaterThan(1);
        expect(curve.evaluate(1)).toBe(1);
    });

    test("the keys are a frozen copy", () => {
        const keys = [key(0, 0), key(1, 1)];
        const curve = new EaseCurve(keys);
        (keys[1] as {value: number}).value = 2;
        expect(curve.evaluate(1)).toBe(1);
        expect([Object.isFrozen(curve.keys), Object.isFrozen(curve.keys[0])]).toEqual([true, true]);
        expect(curve.sourcePath).toBeUndefined();
    });

    test("invalid keys throw naming the key at fault", () => {
        expect(() => new EaseCurve([])).toThrow("EaseCurve: keys must be at least one key, got []");
        expect(() => new EaseCurve([key(0.5, 0), key(0.2, 1)])).toThrow("EaseCurve: keys[1].time must be a time greater than keys[0].time (0.5), got 0.2");
        expect(() => new EaseCurve([key(0.5, 0), key(0.5, 1)])).toThrow("EaseCurve: keys[1].time must be a time greater than keys[0].time (0.5), got 0.5");
        expect(() => new EaseCurve([key(0, Number.NaN)])).toThrow("EaseCurve: keys[0].value must be a finite number, got NaN");
        expect(() => new EaseCurve([key(0, 0), key(1, 1, Number.POSITIVE_INFINITY)])).toThrow("EaseCurve: keys[1].inTangent must be a finite number, got Infinity");
    });
});
