import {describe, expect, test} from "../testing/harness";
import {isNestedWithin, MAX_JSON_NESTING, MAX_WRAPPED_JSON_NESTING, receivedJsonOf} from "./receivedJson";

function nestedLists(levels: number): string {
    return "[".repeat(levels) + "]".repeat(levels);
}

function nestedObjects(levels: number): string {
    return `{"a":`.repeat(levels) + "1" + "}".repeat(levels);
}

describe("JSON from another computer", () => {
    test("is read up to the deepest nesting allowed, in lists and in objects", () => {
        for (const nested of [nestedLists, nestedObjects]) {
            expect(receivedJsonOf(nested(MAX_JSON_NESTING))).toEqual(JSON.parse(nested(MAX_JSON_NESTING)));
            expect(() => receivedJsonOf(nested(MAX_JSON_NESTING + 1))).toThrow(`nests more than ${MAX_JSON_NESTING} levels deep`);
            expect(receivedJsonOf(nested(MAX_WRAPPED_JSON_NESTING), MAX_WRAPPED_JSON_NESTING)).toEqual(JSON.parse(nested(MAX_WRAPPED_JSON_NESTING)));
        }
    });

    test("counts the levels that are open at once, whatever stands side by side", () => {
        const sideBySide = `[${Array.from({length: MAX_JSON_NESTING}, () => `{"a":[]}`).join()}]`;
        expect([isNestedWithin(sideBySide, 3), isNestedWithin(sideBySide, 2)]).toEqual([true, false]);
    });

    test("counts no brackets inside texts, also after escaped quotes and backslashes", () => {
        const texts = [nestedLists(MAX_JSON_NESTING), `"${nestedObjects(MAX_JSON_NESTING)}`, "\\", "\\\"["];
        expect([isNestedWithin(JSON.stringify(texts), 1), receivedJsonOf(JSON.stringify(texts), 1)]).toEqual([true, texts]);
        expect(isNestedWithin(JSON.stringify(["\\", ["\\\"", []]]), 2)).toBe(false);
    });

    test("that is no JSON is refused as before", () => {
        for (const text of ["", "[", "]", "\"", "{\"a\""]) expect(() => receivedJsonOf(text)).toThrow();
    });
});
