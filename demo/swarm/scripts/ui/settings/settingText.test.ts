import {describe, expect, test} from "@jsengine/engine/testing";
import {SwarmSetting, SwarmSettingKind} from "./settingsComponents";
import {NO_DROPDOWN_SELECTION} from "@jsengine/engine/ui";
import {choiceIndexOf, chosenSetting, formatSetting, parsedSetting, settingIsOn, toggledSetting} from "./settingText";

const SEED_MAX = 4294967295;
const TOGGLED_ON_VALUE = 7;

function setting(kind: SwarmSettingKind, min: number = 0, max: number = 0, decimals: number = 0): SwarmSetting {
    const row = new SwarmSetting();
    row.kind = kind;
    row.min = min;
    row.max = max;
    row.decimals = decimals;
    return row;
}

describe("setting text", () => {
    test("values format by kind: numbers to their decimals, unset as empty, text as is", () => {
        expect(formatSetting(setting(SwarmSettingKind.Number, 0, 1, 2), 0.5)).toBe("0.50");
        expect(formatSetting(setting(SwarmSettingKind.OptionalInteger), undefined)).toBe("");
        expect(formatSetting(setting(SwarmSettingKind.Text), "ACE")).toBe("ACE");
    });

    test("a toggle is on when its value is set and round-trips through its toggle", () => {
        const toggle = setting(SwarmSettingKind.Toggle);
        toggle.toggledOnValue = TOGGLED_ON_VALUE;
        expect([settingIsOn(TOGGLED_ON_VALUE), settingIsOn(undefined)]).toEqual([true, false]);
        expect([toggledSetting(toggle, true), toggledSetting(toggle, false)]).toEqual([TOGGLED_ON_VALUE, undefined]);
        for (const on of [true, false]) expect(settingIsOn(toggledSetting(toggle, on))).toBe(on);
        expect(Object.values(SwarmSettingKind)).toEqual(["number", "toggle", "text", "optionalInteger", "choice", "flag"]);
    });

    test("a flag holds a bare on/off value that its toggle shows and sets, and is never typed", () => {
        const flag = setting(SwarmSettingKind.Flag);
        expect([settingIsOn(true), settingIsOn(false)]).toEqual([true, false]);
        expect([toggledSetting(flag, true), toggledSetting(flag, false)]).toEqual([true, false]);
        expect(parsedSetting(flag, "true").valid).toBe(false);
    });

    test("an optional integer takes empty text as unset and rejects fractions and values out of range", () => {
        const seed = setting(SwarmSettingKind.OptionalInteger, 0, SEED_MAX);
        expect(parsedSetting(seed, "")).toEqual({valid: true, value: undefined});
        expect(parsedSetting(seed, " 42 ")).toEqual({valid: true, value: 42});
        expect(parsedSetting(seed, String(SEED_MAX))).toEqual({valid: true, value: SEED_MAX});
        for (const text of ["1.5", "-1", String(SEED_MAX + 1), "seed"]) expect(parsedSetting(seed, text).valid).toBe(false);
    });

    test("text is trimmed and must not be empty", () => {
        const pilot = setting(SwarmSettingKind.Text);
        expect(parsedSetting(pilot, "  MAV ")).toEqual({valid: true, value: "MAV"});
        expect(parsedSetting(pilot, "   ").valid).toBe(false);
        expect(parsedSetting(setting(SwarmSettingKind.Toggle), "1").valid).toBe(false);
        expect(parsedSetting(setting(SwarmSettingKind.Number, 0, 9), "3").valid).toBe(false);    });

    test("a choice maps each value to its place in the row's choices and back, and values it does not list to no selection", () => {
        const glyphs = setting(SwarmSettingKind.Choice);
        glyphs.choices = ["pixelFont", "host"];
        expect([choiceIndexOf(glyphs, "host"), choiceIndexOf(glyphs, "pixelFont"), choiceIndexOf(glyphs, "vector"), choiceIndexOf(glyphs, 1)])
            .toEqual([1, 0, NO_DROPDOWN_SELECTION, NO_DROPDOWN_SELECTION]);
        expect([chosenSetting(glyphs, 0), chosenSetting(glyphs, 1), chosenSetting(glyphs, NO_DROPDOWN_SELECTION)]).toEqual(["pixelFont", "host", undefined]);
    });
});
