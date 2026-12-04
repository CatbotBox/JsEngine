import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {quaternionOfEulerDegrees} from "./fieldValueText";
import type {EulerDegrees} from "./fieldValueText";
import {InvalidFieldText} from "./fieldValueEdits";
import {RotationEulerCache} from "./rotationEulerCache";
import {
    areFiniteDegrees,
    degreesWithAxis,
    rememberRotationDegrees,
    rotationDegreesOf,
    sharedEulerAxisText,
    sharedVectorAxis,
    vectorAxisNumbers,
    withVectorComponent,
} from "./vectorFieldValues";

const FIRST = 1 as Entity;
const SECOND = 2 as Entity;
const ROTATION_FIELD = {entities: [FIRST, SECOND], typeName: "Transform", key: "rotation"};
const Z_AXIS = 2;
const X_AXIS = 0;
const DEGREE_DECIMALS = 3;

function rounded(degrees: EulerDegrees): number[] {
    return degrees.map(value => Number(value.toFixed(DEGREE_DECIMALS)) + 0);
}

describe("vector field values", () => {
    test("an axis edit replaces that component and keeps the others", () => {
        expect(withVectorComponent([1, 2, 3], 3, 1, 7)).toEqual([1, 7, 3]);
        expect(() => withVectorComponent("x", 3, 0, 1)).toThrow(InvalidFieldText);
    });

    test("an axis is shared when every value agrees on it, and reads as numbers per entity", () => {
        const values = [[1, 2, 3], [1, 5, 3]];
        expect([sharedVectorAxis(values, 0), sharedVectorAxis(values, 1)]).toEqual([1, undefined]);
        expect(vectorAxisNumbers(values, 1)).toEqual([2, 5]);
    });
});

describe("rotation fields as Euler degrees", () => {
    test("a quaternion shows as Z-Y-X Euler degrees, and typed degrees round-trip through the quaternion", () => {
        const rotations = new RotationEulerCache();
        const quarterTurnZ = quaternionOfEulerDegrees([0, 0, 90]);
        expect(rounded(rotationDegreesOf(rotations, ROTATION_FIELD, [quarterTurnZ, quarterTurnZ])[0])).toEqual([0, 0, 90]);
        const typed: EulerDegrees = [10, 20, 30];
        expect(rounded(rotationDegreesOf(rotations, ROTATION_FIELD, [quaternionOfEulerDegrees(typed)])[0])).toEqual([10, 20, 30]);
    });

    test("degrees typed for an entity are shown back as typed while its quaternion is unchanged", () => {
        const rotations = new RotationEulerCache();
        const typed: EulerDegrees[] = [[180, 0, 0], [180, 0, 0]];
        const stored = typed.map(quaternionOfEulerDegrees);
        rememberRotationDegrees(rotations, ROTATION_FIELD, stored, typed);
        expect(rotationDegreesOf(rotations, ROTATION_FIELD, stored)).toEqual(typed);
        expect(rounded(rotationDegreesOf(rotations, ROTATION_FIELD, [quaternionOfEulerDegrees([0, 0, 45])])[0])).toEqual([0, 0, 45]);
    });

    test("an axis edit sets that angle on every entity, mixed angles stay per entity, and non-finite angles are refused", () => {
        const degrees: EulerDegrees[] = [[1, 2, 3], [4, 2, 6]];
        expect([sharedEulerAxisText(degrees, X_AXIS), sharedEulerAxisText(degrees, 1)]).toEqual([undefined, "2"]);
        expect(degreesWithAxis(degrees, Z_AXIS, () => 90)).toEqual([[1, 2, 90], [4, 2, 90]]);
        expect(areFiniteDegrees(degreesWithAxis(degrees, Z_AXIS, () => Number.NaN))).toBe(false);
    });
});
