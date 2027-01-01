import type {World} from "@jsengine/engine/core";
import {formatHudLines, formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmConfig} from "../../../generated/resources";
import {swarmProgressOf} from "../../progress/progress";
import {scoreColumns, titleScoresText} from "../hud/hudScoreTables";
import type {TableColumn} from "../hud/hudTable";
import {statsPanelInfo} from "./statsPanel";
import {titleMenuOf, TitlePanel} from "./titleMenu";

const NO_TEXT = "";
const EFFECT_GAP = "   ";
const NO_LINES: readonly string[] = [];

export interface TitleInfo {
    readonly heading: readonly string[];
    readonly body: readonly string[];
    readonly columns: readonly TableColumn[];
    readonly note: readonly string[];
}

export function controlColumns(config: SwarmConfig, values: HudValues): TableColumn[] {
    const rows = config.hud.title.controls.map(control => ({keys: formatHudText(control.keys, values), effect: formatHudText(control.effect, values)}))
        .filter(({keys}) => keys !== NO_TEXT);
    return [
        {lines: rows.map(({keys}) => keys), color: config.hud.colors.accent, align: "end"},
        {lines: rows.map(({effect}) => EFFECT_GAP + effect), color: config.hud.colors.text},
    ];
}

export function titleInfoOf(world: World, config: SwarmConfig, hints: HudValues): TitleInfo | undefined {
    const menu = titleMenuOf(world), title = config.hud.title;
    switch (menu.panel) {
        case TitlePanel.None:
            return undefined;
        case TitlePanel.HowToPlay: {
            const about = {...hints, augmentChoices: config.augments.choices, bossWaves: config.bosses.everyWaves};
            return {heading: formatHudLines(title.howToPlayTitleLines, hints), body: formatHudLines(title.howToPlayLines, about), columns: controlColumns(config, hints), note: NO_LINES};
        }
        case TitlePanel.Stats:
            return statsPanelInfo(config, swarmProgressOf(world), menu.statsPage, hints);
        case TitlePanel.SoloScores:
        case TitlePanel.CoopScores: {
            const scores = titleScoresText(world, config);
            return {heading: scores.heading, body: NO_LINES, columns: scoreColumns(config.hud.colors, scores.columns), note: formatHudLines(config.hud.highScores.titleNoteLines, hints)};
        }
    }
}
