import type {LeaderboardKey, ScoreDetails} from "@jsengine/engine/leaderboards";
import {HighScoreMode} from "./highScores";

const GROUPS: Readonly<Record<HighScoreMode, string>> = {
    [HighScoreMode.Solo]: "solo",
    [HighScoreMode.Coop]: "coop",
};

export function leaderboardOf(mode: HighScoreMode, difficulty: string): LeaderboardKey {
    return {group: GROUPS[mode], board: difficulty};
}

export function scoreDetailsOf(wave: number): ScoreDetails {
    return {wave};
}
