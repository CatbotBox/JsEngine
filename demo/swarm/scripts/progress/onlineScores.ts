import type {World} from "@jsengine/engine/core";
import {leaderboardsOf, scoreResultOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey, ScoreResult} from "@jsengine/engine/leaderboards";
import type {SwarmState} from "../../generated/config";
import {isNetworked, isPlayPhase} from "../session";
import {runSettingsAreCustom} from "../ui/settings/runSettings";
import type {HighScoreEntry} from "./highScores";
import {swarmProgressOf} from "./progress";

const SOLO_GROUP = "solo";
const NOTHING_SENT: ScoreResult = {lineText: "", needsName: false};
const NOTHING_SENT_REVISION = -1;

export function soloLeaderboardOf(difficulty: string): LeaderboardKey {
    return {group: SOLO_GROUP, board: difficulty};
}

export function sendSoloScore(world: World, difficulty: string, {score, wave}: HighScoreEntry): void {
    const board = soloLeaderboardOf(difficulty);
    leaderboardsOf(world).submit(board, score, {wave});
    swarmProgressOf(world).sentBoard = board;
}

export function sentRunResultOf(world: World): ScoreResult {
    const board = swarmProgressOf(world).sentBoard;
    return board === undefined ? NOTHING_SENT : scoreResultOf(world, board);
}

export function sentRunRevisionOf(world: World): number {
    return swarmProgressOf(world).sentBoard === undefined ? NOTHING_SENT_REVISION : leaderboardsOf(world).revision;
}

function playsWithChangedSettings(world: World, state: SwarmState): boolean {
    return state.customRun || (state.paused && runSettingsAreCustom(world));
}

export class SoloRunWatch {
    private _underWay = false;
    private _counts = false;

    public get counts(): boolean {
        return this._counts;
    }

    public follow(world: World, state: SwarmState): void {
        const underWay = isPlayPhase(state.phase);
        if (underWay && !this._underWay) this._counts = true;
        this._underWay = underWay;
        if (isNetworked(world) || playsWithChangedSettings(world, state)) this._counts = false;
    }
}
