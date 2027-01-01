import type {World} from "@jsengine/engine/core";
import {formatHudLines} from "@jsengine/engine/ui";
import {SwarmState} from "../../../generated/resources";
import type {HudColors, SwarmConfig} from "../../../generated/resources";
import {difficultyAt} from "../../flow/runOptions";
import {isNetworked} from "../../session";
import {HighScoreMode} from "../../progress/highScores";
import {gameOverScoreText, NO_NEW_ENTRY, titleScoreText} from "../../progress/highScoreText";
import type {HighScoreText} from "../../progress/highScoreText";
import {swarmProgressOf} from "../../progress/progress";
import {titleMenuOf, TitlePanel} from "../title/titleMenu";
import {uncoveredSpaceOf} from "../look/uiSpace";
import {isScreenUpright} from "../look/uprightFit";
import type {TableColumn} from "./hudTable";

const NO_COLUMNS: HighScoreText["columns"] = [];

export function highScoreModeNow(world: World): HighScoreMode {
    return isNetworked(world) ? HighScoreMode.Coop : HighScoreMode.Solo;
}

export function titleTableRows(world: World, swarmConfig: SwarmConfig): number {
    const scores = swarmConfig.hud.highScores;
    return uncoveredSpaceOf(world).rows >= scores.titleFullTableScreenRows ? scores.tableSize : scores.titleCompactRows;
}

export function scoreColumns(colors: HudColors, columns: HighScoreText["columns"]): TableColumn[] {
    const [rank, score, wave, ship, bestCombo, last] = columns;
    if (rank === undefined) return [];
    if (score === undefined) return [{lines: rank, color: colors.dim}];
    return [
        {lines: rank, color: colors.dim, align: "end"}, {lines: score, color: colors.gold, align: "end"}, {lines: wave, color: colors.text},
        {lines: ship, color: colors.text}, {lines: bestCombo, color: colors.dim}, {lines: last, color: colors.gold},
    ];
}

export function titleScoresText(world: World, swarmConfig: SwarmConfig): HighScoreText {
    const menu = titleMenuOf(world), mode = menu.panel === TitlePanel.CoopScores ? HighScoreMode.Coop : HighScoreMode.Solo;
    const difficulty = difficultyAt(swarmConfig, menu.difficulty).name;
    return titleScoreText(swarmConfig.hud.highScores, swarmProgressOf(world).highScores, mode, difficulty, titleTableRows(world, swarmConfig));
}

export function gameOverScoresText(world: World, swarmConfig: SwarmConfig, difficulty: string, rowLimit: number): HighScoreText {
    const progress = swarmProgressOf(world), mode = highScoreModeNow(world), recorded = progress.newHighScore, scores = swarmConfig.hud.highScores;
    if (world.resources.get(SwarmState).customRun) return {heading: formatHudLines(scores.customRunLines, {}), columns: NO_COLUMNS};
    const newEntry = recorded !== undefined && recorded.mode === mode && recorded.difficulty === difficulty ? recorded.rank : NO_NEW_ENTRY;
    const formats = isScreenUpright(world) ? scores.uprightGameOverColumns : scores.gameOverColumns;
    return gameOverScoreText(scores, formats, progress.highScores, mode, difficulty, newEntry, rowLimit);
}
