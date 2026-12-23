import {describe, expect, test} from "../../testing/harness";
import {EaseCurve} from "../../animation/easeCurve";
import type {EaseCurveKey} from "../../animation/easeCurve";
import {CURVE_PRESETS, MAX_TANGENT_SLOPE, MIN_KEY_TIME_GAP, withKeyAdded, withKeyMoved, withoutKey, withTangent} from "./curveKeys";

const CLOSE_DIGITS = 4;
const KEYS: readonly EaseCurveKey[] = [
    {time: 0, value: 0, inTangent: 0, outTangent: 1},
    {time: 0.4, value: 0.7, inTangent: 0.5, outTangent: 0.5},
    {time: 1, value: 1, inTangent: 1, outTangent: 1},
];

function presetValueAt(name: string, time: number): number {
    return new EaseCurve(CURVE_PRESETS.find(preset => preset.name === name)!.keys).evaluate(time);
}

describe("curve key edits", () => {
    test("a moved key stays between its neighbours and inside 0 to 1, while its value may leave 0 to 1", () => {
        expect(withKeyMoved(KEYS, 1, 0.5, 1.5)[1]).toEqual({...KEYS[1], time: 0.5, value: 1.5});
        expect([withKeyMoved(KEYS, 1, -3, 0)[1].time, withKeyMoved(KEYS, 1, 3, 0)[1].time]).toEqual([MIN_KEY_TIME_GAP, 1 - MIN_KEY_TIME_GAP]);
        expect([withKeyMoved(KEYS, 0, -1, 0)[0].time, withKeyMoved(KEYS, 2, 2, 0)[2].time]).toEqual([0, 1]);
        expect(withKeyMoved(KEYS, 1, NaN, NaN)[1]).toEqual(KEYS[1]);
    });

    test("a tangent sets both sides when linked, one side when single, and is limited in steepness", () => {
        expect(withTangent(KEYS, 1, "out", 2, "linked")[1]).toEqual({...KEYS[1], inTangent: 2, outTangent: 2});
        expect(withTangent(KEYS, 1, "in", 2, "single")[1]).toEqual({...KEYS[1], inTangent: 2});
        expect(withTangent(KEYS, 1, "out", Infinity, "single")[1].outTangent).toBe(MAX_TANGENT_SLOPE);
    });

    test("an added key sits on the curve with its slope, in time order, and not on top of another key", () => {
        const added = withKeyAdded(KEYS, 0.2)!;
        const curve = new EaseCurve(KEYS), withAdded = new EaseCurve(added.keys);
        expect([added.index, added.keys.length, added.keys[1].value]).toEqual([1, KEYS.length + 1, curve.evaluate(0.2)]);
        for (const time of [0.1, 0.3, 0.7]) expect(withAdded.evaluate(time)).toBeCloseTo(curve.evaluate(time), CLOSE_DIGITS);
        expect([withKeyAdded(KEYS, 0.4), withKeyAdded(KEYS, NaN)]).toEqual([undefined, undefined]);
    });

    test("any key but the last remaining one can be removed", () => {
        expect(withoutKey(KEYS, 1)).toEqual([KEYS[0], KEYS[2]]);
        expect([withoutKey([KEYS[0]], 0), withoutKey(KEYS, 7)]).toEqual([undefined, undefined]);
    });

    test("the presets run from 0 to 1 with the shape they are named after", () => {
        expect(presetValueAt("Linear", 0.25)).toBeCloseTo(0.25, CLOSE_DIGITS);
        expect(presetValueAt("Ease In", 0.25)).toBeCloseTo(0.0625, CLOSE_DIGITS);
        expect(presetValueAt("Ease Out", 0.25)).toBeCloseTo(0.4375, CLOSE_DIGITS);
        expect([presetValueAt("Ease In-Out", 0.25) < 0.25, presetValueAt("Ease In-Out", 0.75) > 0.75]).toEqual([true, true]);
    });
});
