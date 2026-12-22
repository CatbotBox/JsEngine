import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmConfig, SwarmRunOptions} from "../../../generated/config";
import {NO_RUN_OPTION_CHOICE} from "../../player/shipComponents";
import {swarmProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";
import type {SwarmTitleAction} from "./titleComponents";

export const TitlePanel = {
    None: "none",
    HowToPlay: "howToPlay",
    SoloScores: "soloScores",
    CoopScores: "coopScores",
} as const;

export type TitlePanel = typeof TitlePanel[keyof typeof TitlePanel];

const NEXT_SCORES_PANEL: Readonly<Record<TitlePanel, TitlePanel>> = {
    [TitlePanel.None]: TitlePanel.SoloScores,
    [TitlePanel.HowToPlay]: TitlePanel.SoloScores,
    [TitlePanel.SoloScores]: TitlePanel.CoopScores,
    [TitlePanel.CoopScores]: TitlePanel.None,
};

export class SwarmTitleMenu extends Resource {
    public ship = NO_RUN_OPTION_CHOICE;
    public difficulty = NO_RUN_OPTION_CHOICE;
    public panel: TitlePanel = TitlePanel.None;
    public focused: SwarmTitleAction | undefined = undefined;
    public coopRequested = false;
}

export function nextScoresPanel(panel: TitlePanel): TitlePanel {
    return NEXT_SCORES_PANEL[panel];
}

export function toggledHowToPlay(panel: TitlePanel): TitlePanel {
    return panel === TitlePanel.HowToPlay ? TitlePanel.None : TitlePanel.HowToPlay;
}

export function showsScores(panel: TitlePanel): boolean {
    return panel === TitlePanel.SoloScores || panel === TitlePanel.CoopScores;
}

export function titleMenuOf(world: World): SwarmTitleMenu {
    const menu = world.resources.getOrCreate(SwarmTitleMenu), options = world.resources.tryGet(SwarmRunOptions);
    if (options !== undefined && (menu.ship === NO_RUN_OPTION_CHOICE || menu.difficulty === NO_RUN_OPTION_CHOICE)) {
        menu.ship = options.ship;
        menu.difficulty = options.difficulty;
    }
    return menu;
}

export function takeTitleCoopRequest(world: World): boolean {
    const menu = world.resources.tryGet(SwarmTitleMenu);
    if (menu === undefined || !menu.coopRequested) return false;
    menu.coopRequested = false;
    return true;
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
