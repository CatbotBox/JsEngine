import {describe, expect, test} from "../testing/harness";
import {Ease, EASE_SCHEMA_MEMBERS, ease} from "./easing";

const START = 0;
const MIDPOINT = 0.5;
const END = 1;
const BEFORE_START = -0.25;
const PAST_END = 1.25;
const TABLE_DIGITS = 9;
const CURVE_NAME = "Curve";

const EXPECTED_AT_MIDPOINT: Readonly<Record<string, number>> = {
    Linear: 0.5,
    SineIn: 0.2928932188134524,
    SineOut: 0.7071067811865476,
    SineInOut: 0.5,
    QuadIn: 0.25,
    QuadOut: 0.75,
    QuadInOut: 0.5,
    CubicIn: 0.125,
    CubicOut: 0.875,
    CubicInOut: 0.5,
    QuartIn: 0.0625,
    QuartOut: 0.9375,
    QuartInOut: 0.5,
    ExpoIn: 0.03125,
    ExpoOut: 0.96875,
    ExpoInOut: 0.5,
    BackIn: -0.0876975,
    BackOut: 1.0876975,
    BackInOut: 0.5,
    ElasticIn: -0.015625,
    ElasticOut: 1.015625,
    ElasticInOut: 0.5,
    BounceIn: 0.234375,
    BounceOut: 0.765625,
    BounceInOut: 0.5,
};

function easeNames(): string[] {
    return Object.keys(Ease).filter(key => Number.isNaN(Number(key)));
}

function functionEaseNames(): string[] {
    return easeNames().filter(name => name !== CURVE_NAME);
}

function easeNamed(name: string): Ease {
    return Ease[name as keyof typeof Ease];
}

describe("ease", () => {
    test("every ease but Curve has an expected midpoint, and every ease a schema member of the same value", () => {
        expect(functionEaseNames().filter(name => EXPECTED_AT_MIDPOINT[name] === undefined)).toEqual([]);
        expect(Object.keys(EASE_SCHEMA_MEMBERS)).toEqual(easeNames());
        expect(easeNames().filter(name => EASE_SCHEMA_MEMBERS[name] !== easeNamed(name))).toEqual([]);
        expect(easeNames()[easeNames().length - 1]).toBe(CURVE_NAME);
    });

    test("every ease starts at exactly 0 and ends at exactly 1, also outside [0, 1]", () => {
        for (const name of functionEaseNames()) {
            expect([name, ease(easeNamed(name), START)]).toEqual([name, START]);
            expect([name, ease(easeNamed(name), END)]).toEqual([name, END]);
            expect([name, ease(easeNamed(name), BEFORE_START)]).toEqual([name, START]);
            expect([name, ease(easeNamed(name), PAST_END)]).toEqual([name, END]);
        }
    });

    test("every ease matches the Penner value at the midpoint", () => {
        for (const name of functionEaseNames()) expect(ease(easeNamed(name), MIDPOINT)).toBeCloseTo(EXPECTED_AT_MIDPOINT[name], TABLE_DIGITS);
    });

    test("Linear returns t itself", () => {
        const t = 0.1 + 0.2;
        expect(Object.is(ease(Ease.Linear, t), t)).toBe(true);
    });

    test("Curve has no function of its own and throws at any t, also at the ends", () => {
        for (const t of [START, MIDPOINT, END, PAST_END]) expect(() => ease(Ease.Curve, t)).toThrow("Ease.Curve has no built-in function");
    });
});
