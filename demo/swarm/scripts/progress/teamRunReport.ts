import type {World} from "@jsengine/engine/core";
import {reportTeamScore} from "@jsengine/engine/leaderboards";
import {SwarmConfig} from "../../generated/resources";
import type {SwarmState} from "../../generated/resources";
import {difficultyAt} from "../flow/runOptions";
import {HighScoreMode} from "./highScores";
import {leaderboardOf, scoreDetailsOf} from "./scoreBoards";

export function reportTeamRun(world: World, {customRun, difficulty, score, wave}: Readonly<SwarmState>): void {
    if (customRun) return;
    reportTeamScore(world, leaderboardOf(HighScoreMode.Coop, difficultyAt(world.resources.get(SwarmConfig), difficulty).name), score, scoreDetailsOf(wave));
}
