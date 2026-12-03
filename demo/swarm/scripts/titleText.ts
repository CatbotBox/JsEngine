import type {World} from "@jsengine/engine/core";
import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmConfig} from "../generated/config";
import {difficultyAt, shipModelAt} from "./runOptions";
import {swarmProgressOf} from "./progress";
import {titleMenuOf} from "./titleMenu";
import {isDifficultyUnlocked, isShipUnlocked} from "./unlocks";

const NOT_LOCKED = "";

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

function lockedText(lockedFormat: string, unlocked: boolean, hint: string): string {
    return unlocked ? NOT_LOCKED : formatHudText(lockedFormat, {hint});
}

export function shipSelectionLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues): string[] {
    const title = config.hud.title, model = shipModelAt(config, choice.ship);
    const locked = lockedText(title.lockedFormat, choice.shipUnlocked, model.unlock.hint);
    return formatHudLines(title.shipLines, {...hints, ship: model.name, shipDescription: model.description, locked});
}

export function difficultySelectionLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues): string[] {
    const title = config.hud.title, difficulty = difficultyAt(config, choice.difficulty);
    const locked = lockedText(title.lockedFormat, choice.difficultyUnlocked, difficulty.unlock.hint);
    return formatHudLines(title.difficultyLines, {...hints, difficulty: difficulty.name, difficultyDescription: difficulty.description, locked});
}

export function selectionPromptLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues): string[] {
    const title = config.hud.title;
    return formatHudLines(choice.shipUnlocked && choice.difficultyUnlocked ? title.promptLines : title.lockedPromptLines, hints);
}
