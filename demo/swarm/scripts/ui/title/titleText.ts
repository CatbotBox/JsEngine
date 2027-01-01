import type {World} from "@jsengine/engine/core";
import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {ShipModel, StatRange, SwarmConfig} from "../../../generated/resources";
import {swarmProgressOf} from "../../progress/progress";
import {titleMenuOf} from "./titleMenu";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";

const NO_LINES: readonly string[] = [];
const NO_SPAN = 0;
const FULL_FRACTION = 1;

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

function statFraction(range: StatRange, value: number): number {
    const span = range.max - range.min;
    return span > NO_SPAN ? (value - range.min) / span : FULL_FRACTION;
}

export interface ShipStatFractions {
    readonly lives: number;
    readonly speed: number;
    readonly fireRate: number;
    readonly bomb: number;
}

export function shipStatFractions(config: SwarmConfig, model: ShipModel): ShipStatFractions {
    const ranges = config.hud.shipStats;
    return {
        lives: statFraction(ranges.lives, config.ship.startLives + model.maxLivesAdded),
        speed: statFraction(ranges.speed, model.moveSpeedMultiplier),
        fireRate: statFraction(ranges.fireRate, model.fireRateMultiplier),
        bomb: statFraction(ranges.bomb, model.bombRadiusMultiplier),
    };
}

export function lockLines(config: SwarmConfig, unlocked: boolean, hint: string): readonly string[] {
    return unlocked ? NO_LINES : [formatHudText(config.hud.title.lockedFormat, {hint})];
}

export function selectionPromptLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues, quitArmed: boolean, startsOnConfirm: boolean): string[] {
    const title = config.hud.title;
    if (quitArmed) return formatHudLines(config.hud.quitConfirm.titlePromptLines, hints);
    if (!choice.shipUnlocked || !choice.difficultyUnlocked) return formatHudLines(title.lockedPromptLines, hints);
    return formatHudLines(startsOnConfirm ? title.promptLines : title.menuPromptLines, hints);
}
