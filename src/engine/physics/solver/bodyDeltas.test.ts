import {describe, expect, test} from "../../testing/harness";
import {BodyDeltas} from "./bodyDeltas";

const SLOT = 0, SLOT_END = 1, OFFSET = 0;
const Z = 2, W = 3;
const ANGLE_PER_HALF_ANGLE = 2;
const ONE_TICK = 1;
const NO_TURN_RADIANS = 0;
const QUARTER_TURN_RADIANS = Math.PI / 2;
const BELOW_FLOAT32_STEP_RADIANS = 1e-8;
const CARRY_TICKS = 1000;
const FLOAT32_ANGLE_STEP_RADIANS = 2e-7;
const QUARTER_TURN_ABOUT_Z = [0, 0, Math.SQRT1_2, Math.SQRT1_2];

function turnEachTick(deltas: BodyDeltas, rotation: Float32Array, ticks: number, radiansAboutZ: number): void {
    for (let tick = 0; tick < ticks; tick++) {
        deltas.reset(SLOT_END);
        deltas.turn(SLOT, NO_TURN_RADIANS, NO_TURN_RADIANS, radiansAboutZ);
        deltas.turnAt(SLOT, rotation, OFFSET);
    }
}

function angleAboutZ(rotation: Float32Array): number {
    return ANGLE_PER_HALF_ANGLE * Math.atan2(rotation[Z], rotation[W]);
}

describe("BodyDeltas.turnAt", () => {
    test("turns too small for the float32 rotation add up across ticks until the stored rotation shows them", () => {
        const deltas = new BodyDeltas(), rotation = Float32Array.from(QUARTER_TURN_ABOUT_Z);
        turnEachTick(deltas, rotation, CARRY_TICKS, BELOW_FLOAT32_STEP_RADIANS);
        const expected = QUARTER_TURN_RADIANS + CARRY_TICKS * BELOW_FLOAT32_STEP_RADIANS;
        expect(Math.abs(angleAboutZ(rotation) - expected)).toBeLessThan(FLOAT32_ANGLE_STEP_RADIANS);
    });

    test("a rotation written from outside replaces the turns carried so far", () => {
        const deltas = new BodyDeltas(), rotation = Float32Array.from(QUARTER_TURN_ABOUT_Z);
        turnEachTick(deltas, rotation, CARRY_TICKS, BELOW_FLOAT32_STEP_RADIANS);
        rotation.set(QUARTER_TURN_ABOUT_Z);
        const written = Array.from(rotation);
        turnEachTick(deltas, rotation, ONE_TICK, BELOW_FLOAT32_STEP_RADIANS);
        expect(Array.from(rotation)).toEqual(written);
    });
});
