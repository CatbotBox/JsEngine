import {describe, expect, test} from "../../../engine/testing/harness";
import {traceNumberText, traceValueText} from "./blueprintTraceText";

describe("blueprint trace value text", () => {
    test("numbers keep three decimals, with tiny and huge ones in three significant digits", () => {
        expect([3.14159, 2, -0.5, 0.0001234, 1234567.8, Number.POSITIVE_INFINITY, -0.0001].map(traceNumberText)).toEqual(["3.142", "2", "-0.5", "0.000123", "1.23e+6", "Infinity", "-0.0001"]);
    });

    test("vectors, booleans, entities, assets and long strings are shown compactly", () => {
        expect([
            traceValueText("vec2", [1.23456, 2]),
            traceValueText("vec3", [0, -1, 100]),
            traceValueText("boolean", true),
            traceValueText("entity", 1048577),
            traceValueText("pendingEntity", null),
            traceValueText("audioClip", "sounds/click.wav"),
            traceValueText("string", "a rather long message"),
            traceValueText("any", null),
        ]).toEqual(["(1.235, 2)", "(0, -1, 100)", "true", "#1048577", "none", "click.wav", "a rather lo…", "null"]);
    });
});
