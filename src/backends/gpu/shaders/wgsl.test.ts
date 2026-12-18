import {describe, expect, test} from "../../../engine/testing/harness";
import {fillWgslPlaceholders, numberedLocationValues} from "./wgsl";

const FIRST_LOCATION = 3;
const LOCATION_COUNT = 2;

describe("fillWgslPlaceholders", () => {
    test("replaces every occurrence of each placeholder with its value", () => {
        expect(fillWgslPlaceholders("@group({{GROUP}}) @binding({{BINDING}}) {{GROUP}}", {GROUP: "0", BINDING: "2"})).toBe("@group(0) @binding(2) 0");
    });

    test("throws when a placeholder in the template has no value", () => {
        expect(() => fillWgslPlaceholders("{{GROUP}} {{BINDING}}", {GROUP: "0"})).toThrow("BINDING");
    });

    test("throws when a value is never used by the template", () => {
        expect(() => fillWgslPlaceholders("{{GROUP}}", {GROUP: "0", BINDING: "2"})).toThrow("BINDING");
    });
});

describe("numberedLocationValues", () => {
    test("numbers consecutive locations from the first one under the prefix", () => {
        expect(numberedLocationValues("MODEL", FIRST_LOCATION, LOCATION_COUNT)).toEqual({MODEL_0_LOCATION: "3", MODEL_1_LOCATION: "4"});
    });
});
