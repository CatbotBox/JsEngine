import {TextColor} from "@jsengine/engine/rendering";
import {TanksConfig} from "../../../generated/resources";
import {tanksProgressOf} from "../../progress/progress";
import {TanksMenuAction} from "../menu/menuComponents";
import type {MenuPageContent} from "../menu/menuPage";
import {TanksStatsLabels, TanksStatsValues} from "./statsComponents";
import {statsLabelsText, statsValuesText} from "./statsText";

export const STATS_PAGE: MenuPageContent = {
    prefabField: "TanksConfig.menu.statsPrefab",
    closeAction: TanksMenuAction.CloseStats,
    prefabOf: menu => menu.statsPrefab,
    showText: (world, menu) => {
        const config = world.resources.get(TanksConfig), hud = config.hud;
        menu.write(TanksStatsLabels, statsLabelsText(config.stats), TextColor.packedRgb(hud.dimTextRgb));
        menu.write(TanksStatsValues, statsValuesText(config.stats, config.freeForAll.hud, tanksProgressOf(world).stats), TextColor.packedRgb(hud.textRgb));
    },
};
