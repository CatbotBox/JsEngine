import {describe, expect, test} from "../../engine/testing/harness";
import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {EASE_CURVE_FILE_FORMAT, EASE_CURVE_FILE_VERSION, parseEaseCurveFile} from "../../engine/animation/easeCurveFile";
import {curveFileKeys, curveFileTextWithKeys, inlineCurveValue, readCurveFieldValue} from "./curveEditing";

const LINEAR: readonly EaseCurveKey[] = [
    {time: 0, value: 0, inTangent: 1, outTangent: 1},
    {time: 1, value: 1, inTangent: 1, outTangent: 1},
];
const THREE_KEYS: readonly EaseCurveKey[] = [
    {time: 0, value: 0, inTangent: 0, outTangent: 1},
    {time: 0.4, value: 0.7, inTangent: 0.5, outTangent: 0.5},
    {time: 1, value: 1, inTangent: 1, outTangent: 1},
];

describe("curve field values", () => {
    test("an empty field, a file reference and inline keys read as such", () => {
        expect(readCurveFieldValue(null)).toEqual({kind: "empty"});
        expect(readCurveFieldValue({path: "curves/hop.curve.json"})).toEqual({kind: "file", path: "curves/hop.curve.json"});
        expect(readCurveFieldValue(inlineCurveValue(THREE_KEYS))).toEqual({kind: "inline", keys: THREE_KEYS});
    });

    test("broken inline keys and other values read as invalid with the reason", () => {
        const backwards = readCurveFieldValue({keys: [{time: 0.5, value: 0, inTangent: 0, outTangent: 0}, {time: 0.2, value: 1, inTangent: 0, outTangent: 0}]});
        expect(backwards.kind).toBe("invalid");
        expect(backwards.kind === "invalid" && backwards.problem.includes("keys[1].time")).toBe(true);
        expect(readCurveFieldValue({keys: []}).kind).toBe("invalid");
        expect(readCurveFieldValue("Linear").kind).toBe("invalid");
    });
});

describe("curve file text", () => {
    const fileText = (keys: readonly EaseCurveKey[]): string => JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, keys}, null, 2) + "\n";

    test("new keys replace the file's keys, keeping its other members, indentation, line ends and final newline", () => {
        const original = JSON.stringify({format: EASE_CURVE_FILE_FORMAT, version: EASE_CURVE_FILE_VERSION, note: "hop", keys: LINEAR}, null, "\t").split("\n").join("\r\n") + "\r\n";
        const edited = curveFileTextWithKeys(original, THREE_KEYS);
        expect(edited.endsWith("}\r\n")).toBe(true);
        expect(edited.includes("\r\n\t\"note\": \"hop\"")).toBe(true);
        expect(edited.split("\r\n").every(line => !line.includes("\n"))).toBe(true);
        expect(parseEaseCurveFile(edited).keys).toEqual(THREE_KEYS);
        expect(curveFileKeys(edited)).toEqual(THREE_KEYS);
    });

    test("a canonical file stays canonical", () => {
        expect(curveFileTextWithKeys(fileText(LINEAR), THREE_KEYS)).toBe(fileText(THREE_KEYS));
    });

    test("a file that is not an ease curve is not rewritten", () => {
        expect(() => curveFileTextWithKeys(JSON.stringify({format: "other", version: 1, keys: LINEAR}), THREE_KEYS, "curves/x.curve.json")).toThrow("format");
        expect(() => curveFileKeys("{", "curves/x.curve.json")).toThrow("not valid JSON");
    });
});
