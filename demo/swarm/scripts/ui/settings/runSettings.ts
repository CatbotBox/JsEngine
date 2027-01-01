import type {World} from "@jsengine/engine/core";
import {GameSettings, isSettingChanged} from "@jsengine/engine/gameSettings";
import {SwarmConfig} from "../../../generated/resources";

const RUN_SETTING_COMPONENT = "SwarmRunSetting";
const ROW_COMPONENT = "SettingRow";

export function runSettingsAreCustom(world: World): boolean {
    if (world.resources.tryGet(GameSettings) === undefined) return false;
    const rows = world.resources.get(SwarmConfig).menu.settingsPrefab?.document.entities ?? [];
    return rows.some(({components}) => components[RUN_SETTING_COMPONENT] !== undefined && isSettingChanged(world, String(components[ROW_COMPONENT].field)));
}
