import type {LeaderboardKey, ScoreDetails} from "@jsengine/engine/leaderboards";
import {isSurvivalTable, RecordTable} from "./progress";

const GROUPS: Readonly<Record<RecordTable, string>> = {
    [RecordTable.Solo]: "campaign",
    [RecordTable.Coop]: "coop",
    [RecordTable.Survival]: "survival",
    [RecordTable.CoopSurvival]: "coop-survival",
};
const STAGE_DETAIL = "stage";
const WAVE_DETAIL = "wave";

function reachedDetailOf(table: RecordTable): string {
    return isSurvivalTable(table) ? WAVE_DETAIL : STAGE_DETAIL;
}

export function leaderboardOf(table: RecordTable, difficulty: string): LeaderboardKey {
    return {group: GROUPS[table], board: difficulty};
}

export function scoreDetailsOf(table: RecordTable, reached: number, kills: number): ScoreDetails {
    return {[reachedDetailOf(table)]: reached, kills};
}

export function reachedIn(table: RecordTable, details: ScoreDetails): number {
    return details[reachedDetailOf(table)];
}
