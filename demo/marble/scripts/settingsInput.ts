import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiEvents, UiFocus, UiSlider, UiToggle} from "@jsengine/engine/ui";
import type {UiChangeEvent} from "@jsengine/engine/ui";
import {MarbleMenuAction} from "./menuComponents";
import {enabledMenuButtonOf} from "./menus";
import {flipFlagSetting, isFlagSetting, stepPercentSetting, writeFlagSetting, writePercentSetting} from "./settingFields";
import {SettingValue} from "./settingsComponents";
import type {MarbleSetting} from "./settingsComponents";
import {settingRowOf} from "./settingsDisplay";

const NO_CHANGES: readonly UiChangeEvent[] = [];

function focusedSetting(world: World): MarbleSetting | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    const button: Entity = enabledMenuButtonOf(world, focused)?.action === MarbleMenuAction.AdjustSetting ? focused : NULL_ENTITY;
    return settingRowOf(world.entityManager, button)?.setting;
}

export function adjustFocusedSetting(world: World, steps: number): void {
    const setting = focusedSetting(world);
    if (setting === undefined) return;
    if (isFlagSetting(setting)) flipFlagSetting(world, setting);
    else stepPercentSetting(world, setting, steps);
}

export function flipFocusedSetting(world: World): void {
    const setting = focusedSetting(world);
    if (setting !== undefined && isFlagSetting(setting)) flipFlagSetting(world, setting);
}

export function applySettingChanges(world: World): void {
    const changes = world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES, entityManager = world.entityManager;
    for (let i = 0; i < changes.length; i++) {
        const target = changes[i].target, setting = settingRowOf(entityManager, target)?.setting;
        if (setting === undefined || !entityManager.hasComponent(target, SettingValue)) continue;
        const slider = entityManager.getComponent<UiSlider>(target, UiSlider), toggle = entityManager.getComponent<UiToggle>(target, UiToggle);
        if (slider !== undefined) writePercentSetting(world, setting, slider.value);
        else if (toggle !== undefined) writeFlagSetting(world, setting, toggle.on);
    }
}
