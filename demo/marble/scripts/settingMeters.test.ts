import {describe, expect, test} from "@jsengine/engine/testing";
import {filledShareOf} from "./settingMeters";

describe("filledShareOf", () => {
    test("runs from empty at the smallest value to full at the largest", () => {
        expect(filledShareOf({value: 50, min: 50, max: 150})).toBe(0);
        expect(filledShareOf({value: 75, min: 50, max: 150})).toBe(0.25);
        expect(filledShareOf({value: 150, min: 50, max: 150})).toBe(1);
    });

    test("stays inside the meter for values out of range and for an empty range", () => {
        expect(filledShareOf({value: 10, min: 50, max: 150})).toBe(0);
        expect(filledShareOf({value: 900, min: 50, max: 150})).toBe(1);
        expect(filledShareOf({value: 5, min: 5, max: 5})).toBe(0);
    });
});
