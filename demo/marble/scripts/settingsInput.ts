import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiEvents, UiFocus, UiSlider, UiToggle} from "@jsengine/engine/ui";
import type {UiChangeEvent} from "@jsengine/engine/ui";
import {enabledMenuButtonOf} from "@jsengine/engine/ui/gameMenu";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {flipFlagSetting, isFlagSetting, stepPercentSetting, writeFlagSetting, writePercentSetting} from "./settingFields";
import {SettingValue} from "./settingsComponents";
import type {MarbleSetting} from "./settingsComponents";
import {settingRowOf} from "./settingsDisplay";

const NO_CHANGES: readonly UiChangeEvent[] = [];

export const SettingAdjustment = {
    NoSetting: "noSetting",
    Changed: "changed",
    AtLimit: "atLimit",
} as const;

export type SettingAdjustment = typeof SettingAdjustment[keyof typeof SettingAdjustment];

function focusedSetting(world: World): MarbleSetting | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    const button: Entity = enabledMenuButtonOf(world, focused, MarbleMenuButton)?.action === MarbleMenuAction.AdjustSetting ? focused : NULL_ENTITY;
    return settingRowOf(world.entityManager, button)?.setting;
}

export function adjustFocusedSetting(world: World, steps: number): SettingAdjustment {
    const setting = focusedSetting(world);
    if (setting === undefined) return SettingAdjustment.NoSetting;
    const changed = isFlagSetting(setting) ? flipFlagSetting(world, setting) : stepPercentSetting(world, setting, steps);
    return changed ? SettingAdjustment.Changed : SettingAdjustment.AtLimit;
}

export function flipFocusedSetting(world: World): boolean {
    const setting = focusedSetting(world);
    return setting !== undefined && isFlagSetting(setting) && flipFlagSetting(world, setting);
}

export function applySettingChanges(world: World): boolean {
    const changes = world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES, entityManager = world.entityManager;
    let changed = false;
    for (let i = 0; i < changes.length; i++) {
        const target = changes[i].target, setting = settingRowOf(entityManager, target)?.setting;
        if (setting === undefined || !entityManager.hasComponent(target, SettingValue)) continue;
        const slider = entityManager.getComponent<UiSlider>(target, UiSlider), toggle = entityManager.getComponent<UiToggle>(target, UiToggle);
        if (slider !== undefined) changed = writePercentSetting(world, setting, slider.value) || changed;
        else if (toggle !== undefined) changed = writeFlagSetting(world, setting, toggle.on) || changed;
    }
    return changed;
}
