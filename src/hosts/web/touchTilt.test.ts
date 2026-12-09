import {describe, expect, test} from "../../engine/testing/harness";
import type {TouchControlsGyroLayout} from "../../engine/input/touchControlsCommandDecoding";
import {TouchGyroDirection, TouchGyroStick} from "../../engine/input/touchControlsGyro";
import {HALF} from "../../engine/math/units";
import {screenQuarterTurns, screenTiltInto, TiltCalibration, tiltDeflectionInto, wrappedDegrees} from "./touchTilt";
import type {StickDeflection} from "./touchStick";

const FULL_TILT_DEGREES = 25;
const DEADZONE_DEGREES = 5;
const HALF_TILT_DEGREES = DEADZONE_DEGREES + (FULL_TILT_DEGREES - DEADZONE_DEGREES) * HALF;
const INSIDE_DEADZONE_DEGREES = 4;
const PAST_FULL_DEGREES = 60;
const BETA = 7;
const GAMMA = 3;
const UPRIGHT = 0;
const LANDSCAPE_LEFT = 90;
const UPSIDE_DOWN = 180;
const LANDSCAPE_RIGHT = 270;
const NEGATIVE_LANDSCAPE_RIGHT = -90;
const NEARLY_LANDSCAPE_LEFT = 88;
const EPSILON_DIGITS = 6;
const NEUTRAL_BETA = 50;
const NEUTRAL_GAMMA = 170;
const ACROSS_THE_WRAP_GAMMA = -170;
const WRAPPED_STEP_DEGREES = 20;

const GYRO: TouchControlsGyroLayout = {
    stick: TouchGyroStick.Left,
    fullTiltDegrees: FULL_TILT_DEGREES,
    deadzoneDegrees: DEADZONE_DEGREES,
    xDirection: TouchGyroDirection.Normal,
    yDirection: TouchGyroDirection.Normal,
};

function fresh(): StickDeflection {
    return {x: 0, y: 0};
}

function expectDeflection(actual: StickDeflection, x: number, y: number): void {
    expect(actual.x).toBeCloseTo(x, EPSILON_DIGITS);
    expect(actual.y).toBeCloseTo(y, EPSILON_DIGITS);
}

describe("screen-relative tilt", () => {
    test("each screen angle maps beta and gamma onto screen x and y", () => {
        expect(screenTiltInto(BETA, GAMMA, UPRIGHT, fresh())).toEqual({x: GAMMA, y: BETA});
        expect(screenTiltInto(BETA, GAMMA, LANDSCAPE_LEFT, fresh())).toEqual({x: BETA, y: -GAMMA});
        expect(screenTiltInto(BETA, GAMMA, UPSIDE_DOWN, fresh())).toEqual({x: -GAMMA, y: -BETA});
        expect(screenTiltInto(BETA, GAMMA, LANDSCAPE_RIGHT, fresh())).toEqual({x: -BETA, y: GAMMA});
        expect(screenTiltInto(BETA, GAMMA, NEGATIVE_LANDSCAPE_RIGHT, fresh())).toEqual({x: -BETA, y: GAMMA});
        expect(screenTiltInto(0, 0, UPSIDE_DOWN, fresh())).toEqual({x: 0, y: 0});
    });

    test("angles snap to the nearest quarter turn, and a non-finite angle counts as upright", () => {
        expect([screenQuarterTurns(NEARLY_LANDSCAPE_LEFT), screenQuarterTurns(NEGATIVE_LANDSCAPE_RIGHT), screenQuarterTurns(Number.NaN)]).toEqual([1, 3, 0]);
    });

    test("differences wrap into -180..180 degrees", () => {
        expect([wrappedDegrees(ACROSS_THE_WRAP_GAMMA - NEUTRAL_GAMMA), wrappedDegrees(NEUTRAL_GAMMA - ACROSS_THE_WRAP_GAMMA)]).toEqual([WRAPPED_STEP_DEGREES, -WRAPPED_STEP_DEGREES]);
    });
});

describe("tiltDeflectionInto", () => {
    test("tilt inside the deadzone is centred; past it the stick ramps to full at the full tilt angle and then holds", () => {
        expect(tiltDeflectionInto(INSIDE_DEADZONE_DEGREES, 0, UPRIGHT, GYRO, fresh())).toEqual({x: 0, y: 0});
        expectDeflection(tiltDeflectionInto(HALF_TILT_DEGREES, 0, UPRIGHT, GYRO, fresh()), 0, HALF);
        expectDeflection(tiltDeflectionInto(0, -FULL_TILT_DEGREES, UPRIGHT, GYRO, fresh()), -1, 0);
        expectDeflection(tiltDeflectionInto(0, PAST_FULL_DEGREES, UPRIGHT, GYRO, fresh()), 1, 0);
    });

    test("a diagonal tilt past full lands on the unit circle", () => {
        const diagonal = tiltDeflectionInto(PAST_FULL_DEGREES, PAST_FULL_DEGREES, UPRIGHT, GYRO, fresh());
        expectDeflection(diagonal, Math.SQRT1_2, Math.SQRT1_2);
    });

    test("inverted directions flip their axis only", () => {
        const invertedX = tiltDeflectionInto(PAST_FULL_DEGREES, PAST_FULL_DEGREES, UPRIGHT, {...GYRO, xDirection: TouchGyroDirection.Inverted}, fresh());
        expectDeflection(invertedX, -Math.SQRT1_2, Math.SQRT1_2);
        const invertedY = tiltDeflectionInto(PAST_FULL_DEGREES, 0, UPRIGHT, {...GYRO, yDirection: TouchGyroDirection.Inverted}, fresh());
        expectDeflection(invertedY, 0, -1);
    });

    test("in landscape the screen-relative mapping applies before the deadzone and scale", () => {
        expectDeflection(tiltDeflectionInto(HALF_TILT_DEGREES, 0, LANDSCAPE_LEFT, GYRO, fresh()), HALF, 0);
        expectDeflection(tiltDeflectionInto(0, HALF_TILT_DEGREES, LANDSCAPE_RIGHT, GYRO, fresh()), 0, HALF);
    });

    test("a full tilt angle no larger than the deadzone gives full deflection just past the deadzone", () => {
        expectDeflection(tiltDeflectionInto(DEADZONE_DEGREES + 1, 0, UPRIGHT, {...GYRO, fullTiltDegrees: DEADZONE_DEGREES}, fresh()), 0, 1);
    });
});

describe("TiltCalibration", () => {
    test("the first reading is neutral and later ones are relative to it, also across the gamma wrap", () => {
        const calibration = new TiltCalibration(), into = fresh();
        expect(calibration.deflectionInto({beta: NEUTRAL_BETA, gamma: NEUTRAL_GAMMA}, UPRIGHT, GYRO, into)).toBe(true);
        expect(into).toEqual({x: 0, y: 0});
        calibration.deflectionInto({beta: NEUTRAL_BETA, gamma: ACROSS_THE_WRAP_GAMMA}, UPRIGHT, GYRO, into);
        expectDeflection(into, HALF + (WRAPPED_STEP_DEGREES - HALF_TILT_DEGREES) / (FULL_TILT_DEGREES - DEADZONE_DEGREES), 0);
    });

    test("readings without angles are skipped and leave calibration waiting", () => {
        const calibration = new TiltCalibration(), into = fresh();
        expect(calibration.deflectionInto({beta: null, gamma: null}, UPRIGHT, GYRO, into)).toBe(false);
        calibration.deflectionInto({beta: NEUTRAL_BETA, gamma: 0}, UPRIGHT, GYRO, into);
        calibration.deflectionInto({beta: NEUTRAL_BETA + HALF_TILT_DEGREES, gamma: 0}, UPRIGHT, GYRO, into);
        expectDeflection(into, 0, HALF);
    });

    test("a different screen quarter turn, or a reset, makes the next reading the new neutral", () => {
        const calibration = new TiltCalibration(), into = fresh();
        calibration.deflectionInto({beta: NEUTRAL_BETA, gamma: 0}, UPRIGHT, GYRO, into);
        calibration.deflectionInto({beta: NEUTRAL_BETA + PAST_FULL_DEGREES, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expect(into).toEqual({x: 0, y: 0});
        calibration.deflectionInto({beta: NEUTRAL_BETA + PAST_FULL_DEGREES + HALF_TILT_DEGREES, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expectDeflection(into, HALF, 0);
        calibration.reset();
        calibration.deflectionInto({beta: 0, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expect(into).toEqual({x: 0, y: 0});
    });
});
