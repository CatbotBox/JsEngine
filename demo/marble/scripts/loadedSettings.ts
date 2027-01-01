import type {World} from "@jsengine/engine/core";
import {GameSettings, useGameSettings} from "@jsengine/engine/gameSettings";
import {requirePrefab} from "@jsengine/engine/scene";
import {MarbleConfig, MarbleSettings} from "../generated/resources";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";

export const SETTINGS_PREFAB_FIELD = "MarbleConfig.settingsPrefab";

export function loadedSettingsOf(world: World): MarbleSettings {
    const settings = world.resources.get(MarbleSettings);
    if (world.resources.tryGet(GameSettings) === undefined) useGameSettings(world, settings, requirePrefab(world.resources.get(MarbleConfig).settingsPrefab, SETTINGS_PREFAB_FIELD, MARBLE_CONFIG_FILE));
    return settings;
}
