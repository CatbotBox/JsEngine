import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

export const SETTINGS_PREFAB_FIELD = "TanksConfig.menu.settingsPrefab";

export class TanksSettingsMenuState extends Resource {
    public open = false;
}

export function openTanksSettings(world: World): void {
    world.resources.getOrCreate(TanksSettingsMenuState).open = true;
}

export function tanksSettingsOpen(world: World): boolean {
    return world.resources.tryGet(TanksSettingsMenuState)?.open === true;
}
