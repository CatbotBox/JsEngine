import type {World} from "@jsengine/engine/core";
import type {BoardResult} from "@jsengine/engine/leaderboards";
import {COLUMN_METRICS, formatHudLines, formatHudText, lineWidthUnits, wrapTextLines} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {GameOverLayout, StatRow, SwarmConfig} from "../../../generated/resources";
import {picksOf} from "../../augments/augmentPicks";
import {gameOverScoresText} from "./hudScoreTables";
import type {HighScoreText} from "../../progress/highScoreText";
import {runResultOf} from "../../progress/onlineScores";
import type {HudFrame} from "./hudValues";
import type {TableColumn} from "./hudTable";
import {nextUnlockLines} from "./nextUnlock";

const NOT_PICKED = 0;
const FACT_VALUE_GAP = "  ";
const FACT_COLUMN_GAP = "     ";
const NO_GAP = "";

export interface ContentColumns {
    readonly augments: number;
    readonly nextUnlock: number;
}

export interface GameOverContent {
    readonly layout: GameOverLayout;
    readonly facts: readonly TableColumn[];
    readonly augments: readonly string[];
    readonly scores: HighScoreText;
    readonly online: BoardResult;
    readonly nextUnlock: readonly string[];
}

function ownedAugmentTexts(config: SwarmConfig, format: string, frame: HudFrame): string[] {
    return config.augments.list.map(({name, tag}, index) => ({name, tag, count: picksOf(frame.state.augmentPicks, index)}))
        .filter(({count}) => count > NOT_PICKED).map(owned => formatHudText(format, owned));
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

function fittedLines(line: string, columns: number): readonly string[] {
    return lineWidthUnits(line, COLUMN_METRICS) > columns ? wrapTextLines(line, columns, COLUMN_METRICS) : [line];
}

function factColumns(config: SwarmConfig, facts: readonly StatRow[], rows: number, values: HudValues): TableColumn[] {
    const colors = config.hud.colors, columns: TableColumn[] = [];
    for (let first = 0; first < facts.length; first += rows) {
        const shown = facts.slice(first, first + rows), gap = first === 0 ? NO_GAP : FACT_COLUMN_GAP;
        columns.push({lines: shown.map(fact => gap + fact.label), color: colors.dim});
        columns.push({lines: shown.map(fact => FACT_VALUE_GAP + formatHudText(fact.value, values)), color: colors.text});
    }
    return columns;
}

export function gameOverContent(world: World, frame: HudFrame, layout: GameOverLayout, values: HudValues, columns: ContentColumns): GameOverContent {
    const config = frame.swarmConfig, banner = config.hud.gameOver, owned = ownedAugmentTexts(config, layout.augmentFormat, frame);
    return {
        layout,
        facts: factColumns(config, banner.facts, layout.factRows, values),
        augments: owned.length === 0 ? formatHudLines(banner.noAugmentLines, values) : packedLines(owned, layout.augmentSeparator, Math.min(layout.augmentColumns, columns.augments)),
        scores: gameOverScoresText(world, config, frame.names.difficulty, layout.scoreRows),
        online: runResultOf(world),
        nextUnlock: nextUnlockLines(world, config, frame.state, frame.names.difficulty).flatMap(line => fittedLines(line, columns.nextUnlock)),
    };
}
