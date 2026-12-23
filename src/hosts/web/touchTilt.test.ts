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
    const mapped = [UPRIGHT, LANDSCAPE_LEFT, UPSIDE_DOWN, LANDSCAPE_RIGHT].map(angle => screenTiltInto(BETA, GAMMA, angle, {x: 0, y: 0}));
    expect(mapped).toEqual([{x: GAMMA, y: BETA}, {x: BETA, y: -GAMMA}, {x: -GAMMA, y: -BETA}, {x: -BETA, y: GAMMA}]);
    expect([88, -90, Number.NaN].map(screenQuarterTurns)).toEqual([1, 3, 0]);
});

describe("tiltDeflectionInto", () => {
    const CASES: [proves: string, beta: number, gamma: number, angle: number, gyro: Partial<TouchControlsGyroLayout>, x: number, y: number][] = [
        ["tilt inside the deadzone is centred", DEADZONE_DEGREES - 1, 0, UPRIGHT, {}, 0, 0],
        ["past the deadzone the stick ramps up", HALF_TILT_DEGREES, 0, UPRIGHT, {}, 0, HALF],
        ["the full tilt angle is full deflection", 0, -FULL_TILT_DEGREES, UPRIGHT, {}, -1, 0],
        ["a diagonal tilt past full lands on the unit circle", PAST_FULL_DEGREES, PAST_FULL_DEGREES, UPRIGHT, {}, DIAGONAL, DIAGONAL],
        ["an inverted x flips only x", PAST_FULL_DEGREES, PAST_FULL_DEGREES, UPRIGHT, {xDirection: TouchGyroDirection.Inverted}, -DIAGONAL, DIAGONAL],
        ["an inverted y flips only y", PAST_FULL_DEGREES, PAST_FULL_DEGREES, UPRIGHT, {yDirection: TouchGyroDirection.Inverted}, DIAGONAL, -DIAGONAL],
        ["in landscape the screen's axes apply before the deadzone and scale", HALF_TILT_DEGREES, 0, LANDSCAPE_LEFT, {}, HALF, 0],
        ["a full tilt angle no larger than the deadzone gives full deflection just past the deadzone", DEADZONE_DEGREES + 1, 0, UPRIGHT, {fullTiltDegrees: DEADZONE_DEGREES}, 0, 1],
    ];
    for (const [proves, beta, gamma, angle, gyro, x, y] of CASES) {
        test(proves, () => expectDeflection(tiltDeflectionInto(beta, gamma, angle, {...GYRO, ...gyro}, {x: 1, y: 1}), x, y));
    }
});

describe("TiltCalibration", () => {
    test("the first reading with angles is neutral and later ones are relative to it, also across the gamma wrap", () => {
        const calibration = new TiltCalibration(), into = {x: 1, y: 1};
        expect(calibration.deflectionInto({beta: null, gamma: null}, UPRIGHT, GYRO, into)).toBe(false);
        expect(calibration.deflectionInto({beta: 50, gamma: 175}, UPRIGHT, GYRO, into)).toBe(true);
        expect(into).toEqual({x: 0, y: 0});
        calibration.deflectionInto({beta: 50, gamma: 175 + HALF_TILT_DEGREES - 360}, UPRIGHT, GYRO, into);
        expectDeflection(into, HALF, 0);
    });

    test("a different screen quarter turn, or a reset, makes the next reading the new neutral", () => {
        const calibration = new TiltCalibration(), into = {x: 1, y: 1};
        calibration.deflectionInto({beta: 50, gamma: 0}, UPRIGHT, GYRO, into);
        calibration.deflectionInto({beta: 80, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expect(into).toEqual({x: 0, y: 0});
        calibration.deflectionInto({beta: 80 + HALF_TILT_DEGREES, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expectDeflection(into, HALF, 0);
        calibration.reset();
        calibration.deflectionInto({beta: 0, gamma: 0}, LANDSCAPE_LEFT, GYRO, into);
        expect(into).toEqual({x: 0, y: 0});
    });
});
