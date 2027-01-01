import type {World} from "@jsengine/engine/core";
import {GameSettings, useGameSettings} from "@jsengine/engine/gameSettings";
import {requirePrefab} from "@jsengine/engine/scene";
import {CONFIG_FILE} from "./configFile";
import {ShopConfig, ShopSettings} from "../generated/resources";

export const SETTINGS_PREFAB_FIELD = "ShopConfig.settingsPrefab";

export function loadedSettingsOf(world: World): ShopSettings {
    const settings = world.resources.get(ShopSettings);
    if (world.resources.tryGet(GameSettings) === undefined) useGameSettings(world, settings, requirePrefab(world.resources.get(ShopConfig).settingsPrefab, SETTINGS_PREFAB_FIELD, CONFIG_FILE));
    return settings;
}
