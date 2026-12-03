import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig, SwarmRunOptions} from "../../../generated/config";
import {NO_RUN_OPTION_CHOICE} from "../../player/shipComponents";
import {swarmProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";

export const TitleScores = {
    Hidden: "hidden",
    Solo: "solo",
    Coop: "coop",
} as const;

export type TitleScores = typeof TitleScores[keyof typeof TitleScores];

const NEXT_TITLE_SCORES: Readonly<Record<TitleScores, TitleScores>> = {
    [TitleScores.Hidden]: TitleScores.Solo,
    [TitleScores.Solo]: TitleScores.Coop,
    [TitleScores.Coop]: TitleScores.Hidden,
};

export class SwarmTitleMenu extends Resource {
    public ship = NO_RUN_OPTION_CHOICE;
    public difficulty = NO_RUN_OPTION_CHOICE;
    public scores: TitleScores = TitleScores.Hidden;
}

export function nextTitleScores(scores: TitleScores): TitleScores {
    return NEXT_TITLE_SCORES[scores];
}

export function titleMenuOf(world: World): SwarmTitleMenu {
    const menu = world.resources.getOrCreate(SwarmTitleMenu), options = world.resources.tryGet(SwarmRunOptions);
    if (options !== undefined && (menu.ship === NO_RUN_OPTION_CHOICE || menu.difficulty === NO_RUN_OPTION_CHOICE)) {
        menu.ship = options.ship;
        menu.difficulty = options.difficulty;
    }
    return menu;
}

export function forgetTitleCursor(world: World): void {
    const menu = world.resources.tryGet(SwarmTitleMenu);
    if (menu === undefined) return;
    menu.ship = NO_RUN_OPTION_CHOICE;
    menu.difficulty = NO_RUN_OPTION_CHOICE;
}

export function titleChoiceUnlocked(world: World): boolean {
    const config = world.resources.tryGet(SwarmConfig);
    if (config === undefined) return true;
    const menu = titleMenuOf(world), unlocks = swarmProgressOf(world).unlocks;
    return isShipUnlocked(config, unlocks, menu.ship) && isDifficultyUnlocked(config, unlocks, menu.difficulty);
}
