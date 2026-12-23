import {describe, expect, test} from "../../engine/testing/harness";
import {decodeFieldValue, encodeFieldValue} from "../../engine/scene";
import type {FieldDecodeContext, FieldEncodeContext, FieldSchema, SceneJsonValue} from "../../engine/scene";
import {
    assetText,
    eulerDegreesOfQuaternion,
    eulerDegreeText,
    inlineImageSize,
    jsonFieldText,
    numberOfWire,
    numberText,
    parseJsonFieldText,
    parseStringText,
    parseTextColorParts,
    parseTextLinesText,
    quaternionOfEulerDegrees,
    stringText,
    textColorParts,
    textForTextColorMode,
    textLinesText,
    wireNumber,
} from "./fieldValueText";

const NULLABLE = {nullable: true};
const NOT_NULLABLE = {nullable: false};
const NUMBER_FIELD: FieldSchema = {key: "value", kind: "number"};
const ROTATION_FIELD: FieldSchema = {key: "xyzw", kind: "rotation"};
const CODEC_PATH = "test";
const CODEC_NUMBERS = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5, -0, 0];

function ignore(): void {
}

const CODEC_ENCODE: FieldEncodeContext = {sceneIdOf: () => undefined, reportDanglingEntity: ignore, reportUnsavedAsset: ignore};
const CODEC_DECODE: FieldDecodeContext = {entityOf: () => undefined, reportDanglingEntity: ignore};

function codecWire(field: FieldSchema, value: unknown): SceneJsonValue {
    return encodeFieldValue(field, value, CODEC_ENCODE, CODEC_PATH);
}

function valueOf(parsed: ReturnType<typeof parseJsonFieldText>): SceneJsonValue | undefined {
    return parsed.valid ? parsed.value : undefined;
}

describe("fieldValueText agrees with the scene codec", () => {
    test("wire numbers are what the codec writes", () => {
        for (const value of CODEC_NUMBERS) {
            const wire = codecWire(NUMBER_FIELD, value);
            expect(wireNumber(value)).toEqual(wire);
            expect(Object.is(numberOfWire(wire), value + 0)).toBe(true);
        }
    });

    test("a quaternion made from Euler degrees is a rotation the codec decodes and re-encodes unchanged", () => {
        const wire = quaternionOfEulerDegrees([10, -20, 135]);
        expect(codecWire(ROTATION_FIELD, decodeFieldValue(ROTATION_FIELD, wire, CODEC_DECODE, CODEC_PATH))).toEqual(wire);
    });
});

describe("fieldValueText numbers", () => {
    test("number text shows wire numbers and the codec's non-finite spellings as they are", () => {
        expect(numberText(1.5)).toBe("1.5");
        expect(numberText("NaN")).toBe("NaN");
        expect(numberText("-Infinity")).toBe("-Infinity");
    });
});

describe("fieldValueText rotation", () => {

    test("the identity quaternion is zero Euler degrees", () => {
        expect(eulerDegreesOfQuaternion([0, 0, 0, 1])).toEqual([0, 0, 0]);
    });

    test("degrees read back from a stored quaternion are the typed ones, down to a thousandth", () => {
        for (const degrees of [[0.125, 0, 0], [0.001, -0.5, 45], [12.345, 60.001, -179.5]] as const) {
            expect(eulerDegreesOfQuaternion(quaternionOfEulerDegrees(degrees))).toEqual([...degrees]);
        }
    });

    test("Euler degree text hides float32 noise and negative zero", () => {
        expect(eulerDegreeText(29.999998)).toBe("30");
        expect(eulerDegreeText(-0.0000001)).toBe("0");
        expect(eulerDegreeText(12.3456)).toBe("12.346");
        expect(eulerDegreeText(Number.NaN)).toBe("NaN");
    });
});

describe("fieldValueText colours", () => {
    test("text colours split into a mode and a text and parse back to the wire form", () => {
        expect(textColorParts("default")).toEqual({mode: "default", text: ""});
        expect(textColorParts({palette: 12})).toEqual({mode: "palette", text: "12"});
        expect(textColorParts("#00FF00")).toEqual({mode: "rgb", text: "#00ff00"});
        expect(valueOf(parseTextColorParts({mode: "default", text: "ignored"}))).toBe("default");
        expect(valueOf(parseTextColorParts({mode: "palette", text: " 255 "}))).toEqual({palette: 255});
        expect(valueOf(parseTextColorParts({mode: "rgb", text: "#123456"}))).toBe("#123456");
        expect(parseTextColorParts({mode: "palette", text: "256"}).valid).toBe(false);
        expect(parseTextColorParts({mode: "palette", text: "-1"}).valid).toBe(false);
        expect(parseTextColorParts({mode: "palette", text: "1.5"}).valid).toBe(false);
        expect(parseTextColorParts({mode: "palette", text: ""}).valid).toBe(false);
        expect(valueOf(parseTextColorParts({mode: "rgb", text: "ff8000"}))).toBe("#ff8000");
        for (const text of ["red", "#fff", "#gggggg"]) expect(parseTextColorParts({mode: "rgb", text}).valid).toBe(false);
    });

    test("switching the text colour mode keeps a text that fits the new mode and otherwise picks one that does", () => {
        expect(textForTextColorMode("default", "12")).toBe("");
        expect(textForTextColorMode("palette", "12")).toBe("12");
        expect(textForTextColorMode("palette", "#ff0000")).toBe("7");
        expect(textForTextColorMode("rgb", "#FF0000")).toBe("#ff0000");
        expect(textForTextColorMode("rgb", "12")).toBe("#ffffff");
        expect(parseTextColorParts({mode: "palette", text: textForTextColorMode("palette", "")}).valid).toBe(true);
    });
});

describe("fieldValueText strings, lines, entities and assets", () => {
    test("a nullable string shows null as empty and saves empty as null", () => {
        expect(stringText(null)).toBe("");
        expect(stringText("#")).toBe("#");
        expect(parseStringText("", NULLABLE)).toBe(null);
        expect(parseStringText("", NOT_NULLABLE)).toBe("");
        expect(parseStringText("x", NULLABLE)).toBe("x");
    });

    test("text lines join with newlines and split on either line ending, empty text being no lines", () => {
        expect(textLinesText(["ab", "", "c"])).toBe("ab\n\nc");
        expect(parseTextLinesText("ab\r\n\nc")).toEqual(["ab", "", "c"]);
        expect(parseTextLinesText("")).toEqual([]);
        expect(textLinesText([])).toBe("");
    });
});

describe("fieldValueText number options and inline images", () => {
    test("inline images show their size, whether summarised or fully encoded inside a list", () => {
        expect(inlineImageSize({inline: {width: 4, height: 2}})).toEqual({width: 4, height: 2});
        expect(inlineImageSize({width: 3, height: 1, rgbaBase64: "AAAA"})).toEqual({width: 3, height: 1});
        expect(inlineImageSize({path: "a.png"})).toBeUndefined();
        expect(assetText({width: 3, height: 1, rgbaBase64: "AAAA"})).toBe("(inline 3x1)");
    });
});

describe("fieldValueText JSON fallback", () => {
    test("values show as indented JSON and parse back; invalid text names the problem", () => {
        const value = {min: 0, max: [1, "Infinity"]};
        expect(jsonFieldText(value)).toBe(JSON.stringify(value, null, 2));
        expect(valueOf(parseJsonFieldText(jsonFieldText(value)))).toEqual(value);
        expect(valueOf(parseJsonFieldText("null"))).toBe(null);
        const parsed = parseJsonFieldText("{min: 1");
        expect(parsed.valid).toBe(false);
        expect(!parsed.valid && parsed.reason.startsWith("not valid JSON")).toBe(true);
    });
});
