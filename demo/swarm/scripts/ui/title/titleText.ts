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

export function shipPickerText(config: SwarmConfig, choice: TitleChoice): string {
    const title = config.hud.title, model = shipModelAt(config, choice.ship);
    return formatHudText(title.shipPickerFormat, {ship: model.name, locked: lockedText(title.lockedFormat, choice.shipUnlocked, model.unlock.hint)});
}

export function shipDetailLines(config: SwarmConfig, choice: TitleChoice): string[] {
    const model = shipModelAt(config, choice.ship);
    return formatHudLines(config.hud.title.shipLines, {shipDescription: model.description, shipStats: shipStatsText(config, model)});
}

export function difficultyPickerText(config: SwarmConfig, choice: TitleChoice): string {
    const title = config.hud.title, difficulty = difficultyAt(config, choice.difficulty);
    return formatHudText(title.difficultyPickerFormat, {difficulty: difficulty.name, locked: lockedText(title.lockedFormat, choice.difficultyUnlocked, difficulty.unlock.hint)});
}

export function difficultyDetailLines(config: SwarmConfig, choice: TitleChoice): string[] {
    return formatHudLines(config.hud.title.difficultyLines, {difficultyDescription: difficultyAt(config, choice.difficulty).description});
}

export function selectionPromptLines(config: SwarmConfig, choice: TitleChoice, hints: HudValues, quitArmed: boolean, startsOnConfirm: boolean): string[] {
    const title = config.hud.title;
    if (quitArmed) return formatHudLines(config.hud.quitConfirm.titlePromptLines, hints);
    if (!choice.shipUnlocked || !choice.difficultyUnlocked) return formatHudLines(title.lockedPromptLines, hints);
    return formatHudLines(startsOnConfirm ? title.promptLines : title.menuPromptLines, hints);
}
