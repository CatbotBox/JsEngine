import type {World} from "@jsengine/engine/core";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey, ScoreDetails} from "@jsengine/engine/leaderboards";
import {TanksPhase} from "../../generated/config";
import type {TanksState} from "../../generated/config";
import {isRunOver} from "../flow/runPhases";
import {isSolo} from "../session";
import type {HighScoreEntry} from "./highScores";
import {isSurvivalTable, RecordTable, tanksProgressOf} from "./progress";

export type SoloRecordTable = typeof RecordTable.Solo | typeof RecordTable.Survival;

const GROUPS: Readonly<Record<SoloRecordTable, string>> = {[RecordTable.Solo]: "campaign", [RecordTable.Survival]: "survival"};
const REACHED_DETAILS: Readonly<Record<SoloRecordTable, string>> = {[RecordTable.Solo]: "stage", [RecordTable.Survival]: "wave"};
const OTHER_MODES = {
    [RecordTable.Solo]: RecordTable.Survival,
    [RecordTable.Survival]: RecordTable.Solo,
    [RecordTable.Coop]: RecordTable.CoopSurvival,
    [RecordTable.CoopSurvival]: RecordTable.Coop,
} as const;

export function isSoloTable(table: RecordTable): table is SoloRecordTable {
    return table === RecordTable.Solo || table === RecordTable.Survival;
}

export function soloTableOf(table: RecordTable): SoloRecordTable {
    return isSurvivalTable(table) ? RecordTable.Survival : RecordTable.Solo;
}

export function otherModeOf<Table extends RecordTable>(table: Table): (typeof OTHER_MODES)[Table] {
    return OTHER_MODES[table];
}

export function reachedIn(table: SoloRecordTable, details: ScoreDetails): number {
    return details[REACHED_DETAILS[table]];
}

export function soloLeaderboardOf(table: SoloRecordTable, difficulty: string): LeaderboardKey {
    return {group: GROUPS[table], board: difficulty};
}

export function sendSoloScore(world: World, table: SoloRecordTable, difficulty: string, {score, stage, kills}: HighScoreEntry): void {
    const board = soloLeaderboardOf(table, difficulty);
    leaderboardsOf(world).submit(board, score, {[REACHED_DETAILS[table]]: stage, kills});
    tanksProgressOf(world).runBoard = board;
}

export class SoloRunWatch {
    private _underWay = false;
    private _counts = false;

    public get counts(): boolean {
        return this._counts;
    }

    public follow(world: World, state: TanksState): void {
        const underWay = state.phase !== TanksPhase.Title && !isRunOver(state.phase);
        if (underWay && !this._underWay) this._counts = true;
        this._underWay = underWay;
        if (!isSolo(world)) this._counts = false;
    }
}
