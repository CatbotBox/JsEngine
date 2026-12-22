import {TanksConfig} from "../../../generated/config";
import {tanksProgressOf} from "../../progress/progress";
import {TanksMenuAction} from "../menu/menuComponents";
import type {MenuPageContent} from "../menu/menuPage";
import {showMenuText} from "../menu/spawnedMenus";
import {TanksStatsLabels, TanksStatsValues} from "./statsComponents";
import {statsLabelsText, statsValuesText} from "./statsText";

export const STATS_PAGE: MenuPageContent = {
    prefabField: "TanksConfig.menu.statsPrefab",
    closeAction: TanksMenuAction.CloseStats,
    prefabOf: menu => menu.statsPrefab,
    showText: (world, entities) => {
        const config = world.resources.get(TanksConfig), hud = config.hud;
        showMenuText(world, entities, TanksStatsLabels, statsLabelsText(config.stats), hud.dimTextRgb);
        showMenuText(world, entities, TanksStatsValues, statsValuesText(config.stats, config.freeForAll.hud, tanksProgressOf(world).stats), hud.textRgb);
    },
};
