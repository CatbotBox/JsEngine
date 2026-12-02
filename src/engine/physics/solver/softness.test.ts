import {describe, expect, test} from "../../testing/harness";
import {Softness} from "./softness";

const BOX2D_V3_CONTACT_HERTZ = 30, BOX2D_V3_DAMPING_RATIO = 10;
const SUBSTEP_SECONDS = 1 / 240;
const RIGID_HERTZ = 0;
const DIGITS = 12, SAG_DIGITS = 9;
const WHOLE = 1;

function softnessOf(hertz: number, dampingRatio: number, seconds: number): Softness {
    const softness = new Softness();
    softness.set(hertz, dampingRatio, seconds);
    return softness;
}

describe("Softness", () => {
    test("mass and impulse scales sum to one, so one solve meets the soft constraint exactly", () => {
        const softness = softnessOf(BOX2D_V3_CONTACT_HERTZ, BOX2D_V3_DAMPING_RATIO, SUBSTEP_SECONDS);
        expect(softness.massScale + softness.impulseScale).toBeCloseTo(WHOLE, DIGITS);
        expect(softness.impulseScale).toBeGreaterThan(0);
    });

    test("the bias rate is omega / (2 zeta + h omega), and a resting load sags by g / omega^2", () => {
        const omega = 2 * Math.PI * BOX2D_V3_CONTACT_HERTZ, softness = softnessOf(BOX2D_V3_CONTACT_HERTZ, BOX2D_V3_DAMPING_RATIO, SUBSTEP_SECONDS);
        expect(softness.biasRate).toBeCloseTo(omega / (2 * BOX2D_V3_DAMPING_RATIO + SUBSTEP_SECONDS * omega), DIGITS);
        expect(softness.biasRate * softness.massScale / softness.impulseScale).toBeCloseTo(SUBSTEP_SECONDS * omega * omega, SAG_DIGITS);
    });

    test("zero hertz is a rigid contact with no bias", () => {
        const softness = softnessOf(BOX2D_V3_CONTACT_HERTZ, BOX2D_V3_DAMPING_RATIO, SUBSTEP_SECONDS);
        softness.set(RIGID_HERTZ, BOX2D_V3_DAMPING_RATIO, SUBSTEP_SECONDS);
        expect([softness.biasRate, softness.massScale, softness.impulseScale]).toEqual([0, 1, 0]);
    });
});
