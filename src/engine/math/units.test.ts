import {describe, expect, test} from "../testing/harness";
import {FULL_TURN_RAD} from "./units";

const HALF_TURNS_PER_FULL_TURN = 2;

describe("units", () => {
    test("a full turn is two pi radians", () => {
        expect(FULL_TURN_RAD).toBe(HALF_TURNS_PER_FULL_TURN * Math.PI);
    });
});
