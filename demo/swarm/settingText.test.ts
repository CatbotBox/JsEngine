import {describe, expect, test} from "@jsengine/engine/testing";
import {SwarmSetting, SwarmSettingKind} from "./components";
import {formatSetting, parsedSetting} from "./settingText";

const SEED_MAX = 4294967295;

function setting(kind: SwarmSettingKind, min: number = 0, max: number = 0, decimals: number = 0): SwarmSetting {
    const row = new SwarmSetting();
    row.kind = kind;
    row.min = min;
    row.max = max;
    row.decimals = decimals;
    return row;
}

describe("setting text", () => {
    test("values format by kind: numbers to their decimals, unset as empty, text as is, toggles and switches as ON or OFF", () => {
        expect(formatSetting(setting(SwarmSettingKind.Number, 0, 1, 2), 0.5)).toBe("0.50");
        expect(formatSetting(setting(SwarmSettingKind.OptionalInteger), undefined)).toBe("");
        expect(formatSetting(setting(SwarmSettingKind.Text), "ACE")).toBe("ACE");
        expect(formatSetting(setting(SwarmSettingKind.Toggle), 7)).toBe("ON");
        expect(formatSetting(setting(SwarmSettingKind.Toggle), undefined)).toBe("OFF");
        expect(formatSetting(setting(SwarmSettingKind.Switch), true)).toBe("ON");
        expect(formatSetting(setting(SwarmSettingKind.Switch), false)).toBe("OFF");
    });

    test("a number is rounded to its decimals and clamped, and empty or non-finite text is rejected", () => {
        const jitter = setting(SwarmSettingKind.Number, 0, 1, 2);
        expect(parsedSetting(jitter, " 0.257 ")).toEqual({valid: true, value: 0.26});
        expect(parsedSetting(jitter, "5")).toEqual({valid: true, value: 1});
        expect(parsedSetting(jitter, "-1e3")).toEqual({valid: true, value: 0});
        for (const text of ["", "  ", "abc", "1,5", "Infinity", "NaN"]) expect(parsedSetting(jitter, text).valid).toBe(false);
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
        expect(parsedSetting(setting(SwarmSettingKind.Switch), "ON").valid).toBe(false);
    });
});
