import {describe, expect, test} from "../../src/engine/testing/harness";
import {fieldOfControl, plainWords, rangeOf, valueOnRange, valueText} from "../../docs/scripts/stage/exampleControl";
import type {ComponentSchema, FieldSchema} from "../../src/engine/scene";

function numberField(key: string): FieldSchema {
    return {kind: "number", key};
}

describe("the controls of an example", () => {
    test("a name is written in plain words", () => {
        expect(plainWords("unitsPerSecond")).toBe("units per second");
        expect(plainWords("size")).toBe("size");
    });

    test("a measure goes from nothing to three times its value", () => {
        expect(rangeOf(numberField("unitsPerSecond"), 30)).toEqual({least: 0, most: 90, step: 1});
        expect(rangeOf(numberField("distanceUnits"), 4)).toEqual({least: 0, most: 12, step: 0.2});
        expect(rangeOf(numberField("bounciness"), 0.3)).toEqual({least: 0, most: 1, step: 0.01});
    });

    test("a count is whole and starts at one", () => {
        expect(rangeOf(numberField("cratesPerFloor"), 5)).toEqual({least: 1, most: 15, step: 1});
        expect(rangeOf({kind: "integer", key: "floors"}, 0)).toEqual({least: 0, most: 1, step: 1});
    });

    test("the schema's own limits win", () => {
        expect(rangeOf({kind: "number", key: "mass", options: {min: 2, max: 8, step: 2}}, 4)).toEqual({least: 2, most: 8, step: 2});
    });

    test("a value stays on the range and its steps", () => {
        expect(valueOnRange({least: 0, most: 1, step: 0.01}, 0.33333)).toBe(0.33);
        expect(valueOnRange({least: 1, most: 15, step: 1}, 40)).toBe(15);
        expect(valueOnRange({least: 1, most: 15, step: 1}, -3)).toBe(1);
    });

    test("booleans are on or off, and other fields have no control", () => {
        const schema = {fields: [{kind: "boolean", key: "isOpen"}, {kind: "string", key: "name", nullable: false}]} as unknown as ComponentSchema;
        expect(valueText(true)).toBe("On");
        expect(fieldOfControl(schema, "isOpen")?.key).toBe("isOpen");
        expect(fieldOfControl(schema, "name")).toBeUndefined();
    });
});
