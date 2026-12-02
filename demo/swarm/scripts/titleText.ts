import type {World} from "@jsengine/engine/core";
import {formatHudLines} from "@jsengine/engine/ui";
import type {SwarmConfig} from "../generated/config";
import {difficultyAt, shipModelAt} from "./runOptions";
import {swarmProgressOf} from "./progress";
import {titleMenuOf} from "./titleMenu";
import {isDifficultyUnlocked, isShipUnlocked} from "./unlocks";

export interface TitleChoice {
    readonly ship: number;
    readonly difficulty: number;
    readonly shipUnlocked: boolean;
    readonly difficultyUnlocked: boolean;
}

export function titleChoiceOf(world: World, config: SwarmConfig): TitleChoice {
    const menu = titleMenuOf(world), unlocks = swarmProgressOf(world).unlocks;
    return {
        ship: menu.ship,
        difficulty: menu.difficulty,
        shipUnlocked: isShipUnlocked(config, unlocks, menu.ship),
        difficultyUnlocked: isDifficultyUnlocked(config, unlocks, menu.difficulty),
    };
}

export function shipSelectionLines(config: SwarmConfig, choice: TitleChoice): string[] {
    const title = config.hud.title, model = shipModelAt(config, choice.ship);
    const lines = formatHudLines(title.shipLines, {ship: model.name, shipDescription: model.description});
    return choice.shipUnlocked ? lines : [...lines, ...formatHudLines(title.lockedLines, {hint: model.unlock.hint})];
}

export function difficultySelectionLines(config: SwarmConfig, choice: TitleChoice): string[] {
    const title = config.hud.title, difficulty = difficultyAt(config, choice.difficulty);
    const lines = formatHudLines(title.difficultyLines, {difficulty: difficulty.name, difficultyDescription: difficulty.description});
    return choice.difficultyUnlocked ? lines : [...lines, ...formatHudLines(title.lockedLines, {hint: difficulty.unlock.hint})];
}

export function selectionPromptLines(config: SwarmConfig, choice: TitleChoice): string[] {
    const title = config.hud.title;
    return choice.shipUnlocked && choice.difficultyUnlocked ? [...title.promptLines] : [...title.lockedPromptLines];
}
