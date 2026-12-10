import type {World} from "@jsengine/engine/core";
import {MarbleConfig, MarbleSettings} from "../generated/config";
import type {SettingRange} from "../generated/config";
import type {SavedSettings} from "./saveDocument";

export function percentWithin(range: SettingRange, percent: number): number {
    const stepped = range.min + Math.round((percent - range.min) / range.step) * range.step;
    return Math.max(range.min, Math.min(range.max, stepped));
}

export function settingsSnapshotOf(settings: MarbleSettings): SavedSettings {
    return {
        musicVolumePercent: settings.musicVolumePercent,
        effectsVolumePercent: settings.effectsVolumePercent,
        tiltSensitivityPercent: settings.tiltSensitivityPercent,
        invertTiltForward: settings.invertTiltForward,
        uiSizePercent: settings.uiSizePercent,
        fullscreen: settings.fullscreen,
        showGhost: settings.showGhost,
        screenShakePercent: settings.screenShakePercent,
        fullEffects: settings.fullEffects,
    };
}

export function applySavedSettings(world: World, savedOrUndefined: SavedSettings | undefined): void {
    const settings = world.resources.tryGet(MarbleSettings), config = world.resources.tryGet(MarbleConfig);
    if (savedOrUndefined === undefined || settings === undefined || config === undefined) return;
    const ranges = config.settingRanges;
    settings.musicVolumePercent = percentWithin(ranges.musicVolumePercent, savedOrUndefined.musicVolumePercent);
    settings.effectsVolumePercent = percentWithin(ranges.effectsVolumePercent, savedOrUndefined.effectsVolumePercent);
    settings.tiltSensitivityPercent = percentWithin(ranges.tiltSensitivityPercent, savedOrUndefined.tiltSensitivityPercent);
    settings.uiSizePercent = percentWithin(ranges.uiSizePercent, savedOrUndefined.uiSizePercent);
    settings.invertTiltForward = savedOrUndefined.invertTiltForward;
    settings.fullscreen = savedOrUndefined.fullscreen;
    if (savedOrUndefined.showGhost !== undefined) settings.showGhost = savedOrUndefined.showGhost;
    if (savedOrUndefined.screenShakePercent !== undefined) settings.screenShakePercent = percentWithin(ranges.screenShakePercent, savedOrUndefined.screenShakePercent);
    if (savedOrUndefined.fullEffects !== undefined) settings.fullEffects = savedOrUndefined.fullEffects;
}
