import type {World} from "@jsengine/engine/core";
import type {HudValues} from "@jsengine/engine/ui";
import {SwarmState} from "../../../generated/config";
import type {SwarmConfig, SwarmRunOptions} from "../../../generated/config";
import {difficultyAt} from "../../flow/runOptions";
import {isNetworked} from "../../session";
import {HighScoreMode} from "../../progress/highScores";
import {customRunScoreLines, gameOverScoreLines, NO_NEW_ENTRY, titleScoreLines} from "../../progress/highScoreText";
import {swarmProgressOf} from "../../progress/progress";
import {showsScores, titleMenuOf, TitlePanel} from "../title/titleMenu";
import {screenRowsOf} from "../title/titleLogo";
import {swarmUiScaleOf} from "../../arena/arena";

export function highScoreModeNow(world: World): HighScoreMode {
    return isNetworked(world) ? HighScoreMode.Coop : HighScoreMode.Solo;
}

export function titleScreenRows(world: World): number {
    return screenRowsOf(world, swarmUiScaleOf(world));
}

export function titleTableRows(world: World, swarmConfig: SwarmConfig): number {
    const scores = swarmConfig.hud.highScores;
    return titleScreenRows(world) >= scores.titleFullTableScreenRows ? scores.tableSize : scores.titleCompactRows;
}

export function titleScoreTableLines(world: World, swarmConfig: SwarmConfig, options: SwarmRunOptions | undefined, hints: HudValues): string[] | undefined {
    if (options === undefined) return undefined;
    const menu = titleMenuOf(world);
    if (!showsScores(menu.panel)) return undefined;
    const mode = menu.panel === TitlePanel.CoopScores ? HighScoreMode.Coop : HighScoreMode.Solo;
    const book = swarmProgressOf(world).highScores, difficulty = difficultyAt(swarmConfig, menu.difficulty).name;
    return titleScoreLines(swarmConfig.hud.highScores, book, mode, difficulty, titleTableRows(world, swarmConfig), hints);
}

export function gameOverScoreTableLines(world: World, swarmConfig: SwarmConfig, difficulty: string, rowLimit: number): string[] {
    const progress = swarmProgressOf(world), mode = highScoreModeNow(world), recorded = progress.newHighScore;
    if (world.resources.get(SwarmState).customRun) return customRunScoreLines(swarmConfig.hud.highScores, mode, difficulty);
    const newEntry = recorded !== undefined && recorded.mode === mode && recorded.difficulty === difficulty ? recorded.rank : NO_NEW_ENTRY;
    return gameOverScoreLines(swarmConfig.hud.highScores, progress.highScores, mode, difficulty, newEntry, rowLimit);
}
