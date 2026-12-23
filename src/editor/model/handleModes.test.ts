import {describe, expect, test} from "../../engine/testing/harness";
import {DEFAULT_HANDLE_MODES, handleModesText, parseHandleModes} from "./handleModes";

describe("handle modes", () => {
    test("the modes round-trip through storage and bad storage falls back per mode", () => {
        const modes = {position: "pivot", rotation: "local"} as const;
        expect(parseHandleModes(handleModesText(modes))).toEqual(modes);
        expect(parseHandleModes(null)).toEqual(DEFAULT_HANDLE_MODES);
        expect(parseHandleModes("{broken")).toEqual(DEFAULT_HANDLE_MODES);
        expect(parseHandleModes(`{"position": "pivot", "rotation": "sideways"}`)).toEqual({position: "pivot", rotation: "global"});
    });
});
