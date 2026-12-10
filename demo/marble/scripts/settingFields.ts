import type {World} from "@jsengine/engine/core";
import {MarbleConfig, MarbleSettings} from "../generated/config";
import type {SettingRange, SettingRanges} from "../generated/config";
import {loadedSettingsOf, rememberSettings} from "./progress";
import {percentWithin, settingsSnapshotOf} from "./savedSettings";
import {MarbleSetting} from "./settingsComponents";

type PercentField = keyof SettingRanges;
type FlagField = "invertTiltForward" | "fullscreen" | "showGhost" | "fullEffects";

const PERCENT_FIELDS: Partial<Readonly<Record<MarbleSetting, PercentField>>> = {
    [MarbleSetting.MusicVolume]: "musicVolumePercent",
    [MarbleSetting.EffectsVolume]: "effectsVolumePercent",
    [MarbleSetting.TiltSensitivity]: "tiltSensitivityPercent",
    [MarbleSetting.UiSize]: "uiSizePercent",
    [MarbleSetting.ScreenShake]: "screenShakePercent",
};

const FLAG_FIELDS: Partial<Readonly<Record<MarbleSetting, FlagField>>> = {
    [MarbleSetting.InvertTilt]: "invertTiltForward",
    [MarbleSetting.Fullscreen]: "fullscreen",
    [MarbleSetting.Ghost]: "showGhost",
    [MarbleSetting.Effects]: "fullEffects",
};

export function isFlagSetting(setting: MarbleSetting): boolean {
    return FLAG_FIELDS[setting] !== undefined;
}

export function settingRangeOf(world: World, setting: MarbleSetting): SettingRange | undefined {
    const field = PERCENT_FIELDS[setting];
    return field === undefined ? undefined : world.resources.get(MarbleConfig).settingRanges[field];
}

export function percentSettingOf(settings: MarbleSettings, setting: MarbleSetting): number | undefined {
    const field = PERCENT_FIELDS[setting];
    return field === undefined ? undefined : settings[field];
}

export function flagSettingOf(settings: MarbleSettings, setting: MarbleSetting): boolean | undefined {
    const field = FLAG_FIELDS[setting];
    return field === undefined ? undefined : settings[field];
}

function remember(world: World, settings: MarbleSettings): void {
    rememberSettings(world, settingsSnapshotOf(settings));
}

export function writePercentSetting(world: World, setting: MarbleSetting, percent: number): boolean {
    const field = PERCENT_FIELDS[setting], range = settingRangeOf(world, setting), settings = loadedSettingsOf(world);
    if (field === undefined || range === undefined) return false;
    const within = percentWithin(range, percent);
    if (settings[field] === within) return false;
    settings[field] = within;
    remember(world, settings);
    return true;
}

export function stepPercentSetting(world: World, setting: MarbleSetting, steps: number): boolean {
    const range = settingRangeOf(world, setting), current = percentSettingOf(loadedSettingsOf(world), setting);
    return range !== undefined && current !== undefined && writePercentSetting(world, setting, current + steps * range.step);
}

export function writeFlagSetting(world: World, setting: MarbleSetting, on: boolean): boolean {
    const field = FLAG_FIELDS[setting], settings = loadedSettingsOf(world);
    if (field === undefined || settings[field] === on) return false;
    settings[field] = on;
    remember(world, settings);
    return true;
}

export function flipFlagSetting(world: World, setting: MarbleSetting): boolean {
    const current = flagSettingOf(loadedSettingsOf(world), setting);
    return current !== undefined && writeFlagSetting(world, setting, !current);
}
