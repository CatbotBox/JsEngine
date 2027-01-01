import type {World} from "@jsengine/engine/core";
import {openNameMenu} from "@jsengine/engine/leaderboards/menu";
import {requirePrefab} from "@jsengine/engine/scene";
import {TanksConfig} from "../../../generated/resources";
import {TANKS_CONFIG_FILE} from "../../session";

const NAME_MENU_PREFAB_FIELD = "TanksConfig.menu.nameMenuPrefab";

export function openTanksNameMenu(world: World): void {
    openNameMenu(world, requirePrefab(world.resources.get(TanksConfig).menu.nameMenuPrefab, NAME_MENU_PREFAB_FIELD, TANKS_CONFIG_FILE));
}
