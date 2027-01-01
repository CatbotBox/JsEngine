import {describe, expect, test} from "../../engine/testing/harness";
import type {TouchControlsGyroLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TouchGyroDirection} from "../../engine/input/touchControlsGyro";
import {HALF} from "../../engine/math/units";
import {gyroLayout} from "./testing/touchLayouts";
import {screenQuarterTurns, screenTiltInto, TiltCalibration, tiltDeflectionInto} from "./touchTilt";
import type {StickDeflection} from "./touchStick";

const FULL_TILT_DEGREES = 25;
const DEADZONE_DEGREES = 5;
const HALF_TILT_DEGREES = 15;
const PAST_FULL_DEGREES = 60;
const BETA = 7;
const GAMMA = 3;
const UPRIGHT = 0;
const LANDSCAPE_LEFT = 90;
const UPSIDE_DOWN = 180;
const LANDSCAPE_RIGHT = 270;
const EPSILON_DIGITS = 6;
const DIAGONAL = Math.SQRT1_2;
const GYRO = gyroLayout({fullTiltDegrees: FULL_TILT_DEGREES, deadzoneDegrees: DEADZONE_DEGREES});

function expectDeflection(actual: StickDeflection, x: number, y: number): void {
    expect(actual.x).toBeCloseTo(x, EPSILON_DIGITS);
    expect(actual.y).toBeCloseTo(y, EPSILON_DIGITS);
}

test("each screen angle, snapped to a quarter turn, maps beta and gamma onto screen x and y", () => {
    const angles = [UPRIGHT, LANDSCAPE_LEFT, UPSIDE_DOWN, LANDSCAPE_RIGHT];
    const leaned = [{x: 0, y: BETA}, {x: BETA, y: 0}, {x: 0, y: -BETA}, {x: -BETA, y: 0}], rolled = [{x: GAMMA, y: 0}, {x: 0, y: -GAMMA}, {x: -GAMMA, y: 0}, {x: 0, y: GAMMA}];
    for (const [i, angle] of angles.entries()) {
        expectDeflection(screenTiltInto(BETA, 0, angle, {x: 0, y: 0}), leaned[i].x, leaned[i].y);
        expectDeflection(screenTiltInto(0, GAMMA, angle, {x: 0, y: 0}), rolled[i].x, rolled[i].y);
    }
    expect([88, -90, Number.NaN].map(screenQuarterTurns)).toEqual([1, 3, 0]);
});

describe("tiltDeflectionInto", () => {
    const CASES: [proves: string, xDegrees: number, yDegrees: number, gyro: Partial<TouchControlsGyroLayout>, x: number, y: number][] = [
        ["tilt inside the deadzone is centred", 0, DEADZONE_DEGREES - 1, {}, 0, 0],
        ["past the deadzone the stick ramps up", 0, HALF_TILT_DEGREES, {}, 0, HALF],
        ["the full tilt angle is full deflection", -FULL_TILT_DEGREES, 0, {}, -1, 0],
        ["a diagonal tilt past full lands on the unit circle", PAST_FULL_DEGREES, PAST_FULL_DEGREES, {}, DIAGONAL, DIAGONAL],
        ["an inverted x flips only x", PAST_FULL_DEGREES, PAST_FULL_DEGREES, {xDirection: TouchGyroDirection.Inverted}, -DIAGONAL, DIAGONAL],
        ["an inverted y flips only y", PAST_FULL_DEGREES, PAST_FULL_DEGREES, {yDirection: TouchGyroDirection.Inverted}, DIAGONAL, -DIAGONAL],
        ["a full tilt angle no larger than the deadzone gives full deflection just past the deadzone", 0, DEADZONE_DEGREES + 1, {fullTiltDegrees: DEADZONE_DEGREES}, 0, 1],
    ];
    for (const [proves, xDegrees, yDegrees, gyro, x, y] of CASES) {
        test(proves, () => expectDeflection(tiltDeflectionInto(xDegrees, yDegrees, {...GYRO, ...gyro}, {x: 1, y: 1}), x, y));
    }
});

describe("TiltCalibration", () => {
    test("the first reading with angles is neutral and later ones are relative to it", () => {
        const calibration = new TiltCalibration(), into = {x: 1, y: 1};
        expect(calibration.deflectionInto({beta: null, gamma: null}, UPRIGHT, GYRO, into)).toBe(false);
        expect(calibration.deflectionInto({beta: 0, gamma: 40}, UPRIGHT, GYRO, into)).toBe(true);
        expect(into).toEqual({x: 0, y: 0});
        calibration.deflectionInto({beta: 0, gamma: 40 + HALF_TILT_DEGREES}, UPRIGHT, GYRO, into);
        expectDeflection(into, HALF, 0);
    });

    test("a phone held upright on its side leans on smoothly past vertical, where beta and gamma flip", () => {
        const calibration = new TiltCalibration(), into = {x: 1, y: 1};
        calibration.deflectionInto({beta: 0, gamma: -80}, LANDSCAPE_LEFT, GYRO, into);
        calibration.deflectionInto({beta: 180, gamma: 180 - 80 - HALF_TILT_DEGREES}, LANDSCAPE_LEFT, GYRO, into);
        expectDeflection(into, 0, HALF);
    });

    test("a different screen quarter turn, or a reset, makes the next reading the new neutral", () => {
        const calibration = new TiltCalibration(), into = {x: 1, y: 1};
        calibration.deflectionInto({beta: 50, gamma: 0}, UPRIGHT, GYRO, into);
        calibration.deflectionInto({beta: 40, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expect(into).toEqual({x: 0, y: 0});
        calibration.deflectionInto({beta: 40 + HALF_TILT_DEGREES, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expectDeflection(into, HALF, 0);
        calibration.reset();
        calibration.deflectionInto({beta: 0, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expect(into).toEqual({x: 0, y: 0});
    });
});

describe("TiltCalibration with the picture locked to landscape", () => {
    const LEVEL_HOLD_DEGREES = 40;
    const HELD_UPRIGHT = {beta: 70, gamma: 0};
    const HOLDS = [
        {side: "turned left", angle: LANDSCAPE_LEFT, level: {beta: 0, gamma: -LEVEL_HOLD_DEGREES}, rightSideDown: {beta: HALF_TILT_DEGREES, gamma: -LEVEL_HOLD_DEGREES}},
        {side: "turned right", angle: LANDSCAPE_RIGHT, level: {beta: 0, gamma: LEVEL_HOLD_DEGREES}, rightSideDown: {beta: -HALF_TILT_DEGREES, gamma: LEVEL_HOLD_DEGREES}},
    ];
    for (const {side, angle, level, rightSideDown} of HOLDS) {
        test(`${side}: the neutral waits while the phone is still upright, then is taken where it is held`, () => {
            const calibration = new TiltCalibration(), into = {x: 1, y: 1};
            calibration.deflectionInto(HELD_UPRIGHT, angle, GYRO, into);
            expectDeflection(into, 0, 0);
            calibration.deflectionInto(level, angle, GYRO, into);
            expectDeflection(into, 0, 0);
            calibration.deflectionInto(rightSideDown, angle, GYRO, into);
            expect(into.x).toBeGreaterThan(0);
            expect(Math.abs(into.y) < into.x).toBe(true);
        });
    }

    test("the lock turning the picture to the other landscape takes a new neutral", () => {
        const calibration = new TiltCalibration(), into = {x: 1, y: 1};
        calibration.deflectionInto(HOLDS[0].level, LANDSCAPE_LEFT, GYRO, into);
        calibration.deflectionInto(HOLDS[1].level, LANDSCAPE_RIGHT, GYRO, into);
        expectDeflection(into, 0, 0);
    });
});
