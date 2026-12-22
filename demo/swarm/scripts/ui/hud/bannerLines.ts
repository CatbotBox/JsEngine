import type {InputDevice} from "@jsengine/engine/input";
import {COLUMN_METRICS, formatHudLines, formatHudText, lineWidthUnits} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {Int} from "@jsengine/engine/scene";
import {SwarmConfig, SwarmState} from "../../../generated/config";
import type {AugmentConfig, BossesConfig, ControlHint, EnemySpawn, GameOverBanner, GameOverLayout, TitleBanner, WaveBanner} from "../../../generated/config";
import {picksOf} from "../../augments/augmentPicks";
import {bossKindAt, bossStatsOf, isBossWave} from "../../bosses/bossWaves";
import {augmentChoiceKeyFor} from "../../input/controlHints";

const NO_TEXT = "";
const NOT_PICKED = 0;
const KEY_EFFECT_GAP = 2;
const NO_REROLLS = 0;
const NO_INCOMING_LINE = "";

function widestLength(lines: readonly string[]): number {
    let width = 0;
    for (const line of lines) width = Math.max(width, line.length);
    return width;
}

function controlLines(controls: readonly ControlHint[], keyColumns: number, values: HudValues): string[] {
    const rows = controls.map(control => ({keys: formatHudText(control.keys, values), effect: formatHudText(control.effect, values)})).filter(row => row.keys !== NO_TEXT);
    const columns = Math.max(keyColumns, widestLength(rows.map(row => row.keys)) + KEY_EFFECT_GAP);
    const lines = rows.map(row => row.keys.padEnd(columns) + row.effect);
    const width = widestLength(lines);
    return lines.map(line => line.padEnd(width));
}

export function titleLines(title: TitleBanner, values: HudValues, promptLines: readonly string[] | undefined, scoreLines: readonly string[] | undefined): string[] {
    const lines = scoreLines ?? controlLines(title.controls, title.controlKeyColumns, values);
    return promptLines === undefined ? [...lines] : [...lines, ...promptLines];
}

export function howToPlayLines(swarmConfig: SwarmConfig, values: HudValues): string[] {
    const title = swarmConfig.hud.title, about = {...values, augmentChoices: swarmConfig.augments.choices, bossWaves: swarmConfig.bosses.everyWaves};
    return [...formatHudLines(title.howToPlayLines, about), NO_TEXT, ...controlLines(title.controls, title.controlKeyColumns, values)];
}

export function promptLinesOf(promptLines: readonly string[], armedPromptLines: readonly string[], quitArmed: boolean, values: HudValues): string[] {
    return formatHudLines(quitArmed ? armedPromptLines : promptLines, values);
}

function bombEarnedLines(banner: WaveBanner, state: SwarmState, values: HudValues): string[] {
    return state.lastClearEarnedBomb ? formatHudLines(banner.bombEarnedLines, values) : [];
}

function newEnemyLines(banner: WaveBanner, enemies: readonly EnemySpawn[], wave: number): string[] {
    const lines: string[] = [];
    for (const enemy of enemies) {
        if (enemy.firstWave !== wave || enemy.incoming === NO_INCOMING_LINE) continue;
        lines.push(...formatHudLines(banner.newEnemyLines, {name: enemy.name, incoming: enemy.incoming}));
    }
    return lines;
}

function bossLines(banner: WaveBanner, bosses: BossesConfig, wave: number): string[] {
    if (!isBossWave(bosses, wave)) return [];
    const stats = bossStatsOf(bosses, bossKindAt(bosses, wave));
    return formatHudLines(banner.bossLines, {name: stats.name, warning: stats.warning});
}

export function waveLines(banner: WaveBanner, swarmConfig: SwarmConfig, state: SwarmState, values: HudValues): string[] {
    return [
        ...formatHudLines(banner.lines, values),
        ...bombEarnedLines(banner, state, values),
        ...newEnemyLines(banner, swarmConfig.waves.enemies, state.wave),
        ...bossLines(banner, swarmConfig.bosses, state.wave),
    ];
}

function ownedAugmentTexts(format: string, augments: readonly AugmentConfig[], picks: readonly Int[]): string[] {
    const texts: string[] = [];
    for (let index = 0; index < augments.length; index++) {
        const count = picksOf(picks, index);
        if (count > NOT_PICKED) texts.push(formatHudText(format, {name: augments[index].name, tag: augments[index].tag, count}));
    }
    return texts;
}

function packedLines(texts: readonly string[], separator: string, columns: number): string[] {
    const lines: string[] = [];
    for (const text of texts) {
        const last = lines.length - 1, joined = lines.length === 0 ? text : lines[last] + separator + text;
        if (lines.length === 0 || lineWidthUnits(joined, COLUMN_METRICS) > columns) lines.push(text);
        else lines[last] = joined;
    }
    return lines;
}

export function gameOverLines(banner: GameOverBanner, layout: GameOverLayout, augments: readonly AugmentConfig[], state: SwarmState, values: HudValues,
    scoreLines: readonly string[], unlockLines: readonly string[], columns: number): string[] {
    const owned = ownedAugmentTexts(layout.augmentFormat, augments, state.augmentPicks);
    const lines = [
        ...formatHudLines(banner.lines, values),
        ...formatHudLines(owned.length === 0 ? banner.noAugmentLines : banner.augmentLines, values),
        ...packedLines(owned, layout.augmentSeparator, Math.min(layout.augmentColumns, columns)),
        ...scoreLines,
        ...unlockLines,
    ];
    return layout.blankLines ? lines : lines.filter(line => line !== NO_TEXT);
}

export function augmentChoiceLines(swarmConfig: SwarmConfig, state: SwarmState, ownedPicks: readonly Int[], values: HudValues, device: InputDevice): string[] {
    const config = swarmConfig.hud, banner = config.augmentChoice, augments = swarmConfig.augments.list;
    const lines = [...formatHudLines(banner.lines, values), ...bombEarnedLines(config.wave, state, values)];
    state.augmentChoices.forEach((index, choice) => {
        const augment = augments[index];
        if (augment === undefined) return;
        const owned = picksOf(ownedPicks, index), key = augmentChoiceKeyFor(config.hints, device, choice);
        lines.push(...formatHudLines(banner.choiceLines, {...values, key, name: augment.name, upside: augment.upside, downside: augment.downside, owned}));
    });
    const rerollValues = {...values, skipBombs: swarmConfig.augments.skipBombs};
    lines.push(...formatHudLines(state.rerolls > NO_REROLLS ? banner.rerollLines : banner.noRerollLines, rerollValues));
    lines.push(...formatHudLines(banner.promptLines, values));
    return lines;
}
