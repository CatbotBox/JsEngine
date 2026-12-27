import type {World} from "@jsengine/engine/core";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {TanksPhase} from "../../generated/config";
import type {TanksState} from "../../generated/config";
import {isRunOver} from "../flow/runPhases";
import {isSolo} from "../session";
import type {HighScoreEntry} from "./highScores";
import {RecordTable} from "./progress";

export type SoloRecordTable = typeof RecordTable.Solo | typeof RecordTable.Survival;

const GROUPS: Readonly<Record<SoloRecordTable, string>> = {[RecordTable.Solo]: "campaign", [RecordTable.Survival]: "survival"};
const REACHED_DETAILS: Readonly<Record<SoloRecordTable, string>> = {[RecordTable.Solo]: "stage", [RecordTable.Survival]: "wave"};

export function isSoloTable(table: RecordTable): table is SoloRecordTable {
    return table === RecordTable.Solo || table === RecordTable.Survival;
}

export function soloLeaderboardOf(table: SoloRecordTable, difficulty: string): LeaderboardKey {
    return {group: GROUPS[table], board: difficulty};
}

export function sendSoloScore(world: World, table: SoloRecordTable, difficulty: string, {score, stage, kills}: HighScoreEntry): void {
    leaderboardsOf(world).submit(soloLeaderboardOf(table, difficulty), score, {[REACHED_DETAILS[table]]: stage, kills});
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
