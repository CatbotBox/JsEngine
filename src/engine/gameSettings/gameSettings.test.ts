import {World} from "../core";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {changeSetting, GameSettings, isSettingChanged, resetGameSettings, settingValueOf} from "./gameSettings";
import {savedSettingsIn, SHIPPED_VOLUME, startWithSettings, Tuning} from "./settingsTestRig";
import {SettingRow} from "./settingComponents";
import type {SettingData} from "./settingRules";

const CHANGED = {"volume": 0.75, "shake": false, "glyphs": "smooth", "pilot": "MAV", "seed": 7, "display.fullscreen": false};

function valuesOf({volume, shake, glyphs, pilot, seed, display}: Tuning): unknown[] {
    return [volume, shake, glyphs, pilot, seed, display.fullscreen];
}

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

describe("game settings", () => {
    test("a change reaches its field and is saved, and the next start brings it back", () => {
        const world = newWorld(), tuning = startWithSettings(world);
        for (const [field, value] of Object.entries(CHANGED)) expect([isSettingChanged(world, field), changeSetting(world, field, value), isSettingChanged(world, field)]).toEqual([false, true, true]);
        expect([valuesOf(tuning), savedSettingsIn(world)]).toEqual([Object.values(CHANGED), CHANGED]);
        expect(valuesOf(startWithSettings(newWorld(), CHANGED))).toEqual(Object.values(CHANGED));
    });

    test("changing a setting to the value it has saves nothing", () => {
        const world = newWorld();
        startWithSettings(world);
        expect([changeSetting(world, "volume", SHIPPED_VOLUME), savedSettingsIn(world)]).toEqual([false, {}]);
    });

    test("saved values the menu couldn't set are left out, each with a warning", () => {
        const wrong: Record<string, SettingData> = {volume: 1.5, shake: 1, glyphs: "vector", pilot: " ", seed: 0.5, engine: 3};
        const world = newWorld();
        let tuning: Tuning | undefined;
        const warnings = consoleMessagesDuring("warn", () => {
            tuning = startWithSettings(world, {...wrong, "display.fullscreen": false});
        });
        expect(warnings.map(warning => warning.split('"')[1])).toEqual(Object.keys(wrong));
        expect(valuesOf(tuning!)).toEqual([SHIPPED_VOLUME, true, "pixel", "ACE", undefined, false]);
    });

    test("a reset brings the shipped values back and forgets the saved ones", () => {
        const world = newWorld(), tuning = startWithSettings(world, CHANGED);
        resetGameSettings(world);
        expect([valuesOf(tuning), savedSettingsIn(world)]).toEqual([[SHIPPED_VOLUME, true, "pixel", "ACE", undefined, true], {}]);
    });

    test("a row for a field the settings don't have is refused at the start", () => {
        const row = Object.assign(new SettingRow(), {field: "display.engine"});
        expect(() => new GameSettings(new Tuning(), new Map([[row.field, row]]))).toThrow('"display.engine" names no number setting of Tuning');
    });

    test("a setting the menu doesn't list can't be read", () => {
        const world = newWorld();
        startWithSettings(world);
        expect(() => settingValueOf(world, "engine")).toThrow('no SettingRow for "engine"');
    });
});
