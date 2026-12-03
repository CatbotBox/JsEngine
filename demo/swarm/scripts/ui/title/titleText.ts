import type {World} from "@jsengine/engine/core";
import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {ShipModel, ShipStatBars, StatRange, SwarmConfig} from "../../../generated/config";
import {difficultyAt, shipModelAt} from "../../flow/runOptions";
import {swarmProgressOf} from "../../progress/progress";
import {titleMenuOf} from "./titleMenu";
import {isDifficultyUnlocked, isShipUnlocked} from "../../progress/unlocks";

const NOT_LOCKED = "";
const NO_SPAN = 0;
const NO_CELLS = 0;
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

function lockedText(lockedFormat: string, unlocked: boolean, hint: string): string {
    return unlocked ? NOT_LOCKED : formatHudText(lockedFormat, {hint});
}

function statBar(bars: ShipStatBars, range: StatRange, value: number): string {
    const span = range.max - range.min;
    const fraction = span > NO_SPAN ? (value - range.min) / span : FULL_FRACTION;
    const filled = Math.min(bars.cells, Math.max(NO_CELLS, Math.round(bars.cells * fraction)));
    return bars.filled.repeat(filled) + bars.empty.repeat(bars.cells - filled);
}

export function shipStatsText(config: SwarmConfig, model: ShipModel): string {
    const bars = config.hud.shipStats;
    return formatHudText(bars.format, {
        lives: statBar(bars, bars.lives, config.ship.startLives + model.maxLivesAdded),
        speed: statBar(bars, bars.speed, model.moveSpeedMultiplier),
        fireRate: statBar(bars, bars.fireRate, model.fireRateMultiplier),
        bomb: statBar(bars, bars.bomb, model.bombRadiusMultiplier),
    });
}

export function shipSelectionLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues): string[] {
    const title = config.hud.title, model = shipModelAt(config, choice.ship);
    const locked = lockedText(title.lockedFormat, choice.shipUnlocked, model.unlock.hint);
    return formatHudLines(title.shipLines, {...hints, ship: model.name, shipDescription: model.description, shipStats: shipStatsText(config, model), locked});
}

export function difficultySelectionLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues): string[] {
    const title = config.hud.title, difficulty = difficultyAt(config, choice.difficulty);
    const locked = lockedText(title.lockedFormat, choice.difficultyUnlocked, difficulty.unlock.hint);
    return formatHudLines(title.difficultyLines, {...hints, difficulty: difficulty.name, difficultyDescription: difficulty.description, locked});
}

export function selectionPromptLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues, quitArmed: boolean): string[] {
    const title = config.hud.title;
    if (quitArmed) return formatHudLines(config.hud.quitConfirm.titlePromptLines, hints);
    return formatHudLines(choice.shipUnlocked && choice.difficultyUnlocked ? title.promptLines : title.lockedPromptLines, hints);
}
