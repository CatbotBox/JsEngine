import type {World} from "@jsengine/engine/core";
import {reportTeamScore} from "@jsengine/engine/leaderboards";
import {TanksConfig} from "../../generated/resources";
import type {TanksState} from "../../generated/resources";
import {difficultyAt} from "../campaign";
import {waveNumberOf} from "../survival/survivalWaves";
import {RecordTable} from "./progress";
import {leaderboardOf, scoreDetailsOf} from "./recordBoards";

const FIRST_STAGE_NUMBER = 1;

export function reportTeamRun(world: World, {survival, difficulty, stage, wave, score, kills}: Readonly<TanksState>): void {
    const table = survival ? RecordTable.CoopSurvival : RecordTable.Coop, reached = survival ? waveNumberOf(wave) : stage + FIRST_STAGE_NUMBER;
    reportTeamScore(world, leaderboardOf(table, difficultyAt(world.resources.get(TanksConfig), difficulty).name), score, scoreDetailsOf(table, reached, kills));
}
