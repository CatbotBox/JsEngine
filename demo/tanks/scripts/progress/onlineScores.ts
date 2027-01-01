import {CoopRole, coopSessionOf} from "@jsengine/engine/coop";
import type {World} from "@jsengine/engine/core";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import {TanksPhase} from "../../generated/resources";
import type {TanksState} from "../../generated/resources";
import {isRunOver} from "../flow/runPhases";
import {isSolo} from "../session";
import type {HighScoreEntry} from "./highScores";
import {isSurvivalTable, RecordTable, tanksProgressOf} from "./progress";
import {leaderboardOf, scoreDetailsOf} from "./recordBoards";

export type SoloRecordTable = typeof RecordTable.Solo | typeof RecordTable.Survival;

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

export function sendSoloScore(world: World, table: SoloRecordTable, difficulty: string, {score, stage, kills}: HighScoreEntry): void {
    const board = leaderboardOf(table, difficulty);
    leaderboardsOf(world).submit(board, score, scoreDetailsOf(table, stage, kills));
    tanksProgressOf(world).runBoard = board;
}

export function isInMatch(world: World): boolean {
    return !isSolo(world) && coopSessionOf(world).role === CoopRole.Matched;
}

export function loadTeamResult(world: World, table: RecordTable, difficulty: string): void {
    const board = leaderboardOf(table, difficulty);
    leaderboardsOf(world).refresh(board);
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
