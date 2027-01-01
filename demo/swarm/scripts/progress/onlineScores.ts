import {CoopRole, coopSessionOf} from "@jsengine/engine/coop";
import type {World} from "@jsengine/engine/core";
import {boardResultOf, leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {BoardResult} from "@jsengine/engine/leaderboards";
import type {SwarmState} from "../../generated/resources";
import {isConnectedClient, isNetworked, isPlayPhase} from "../session";
import {runSettingsAreCustom} from "../ui/settings/runSettings";
import {HighScoreMode} from "./highScores";
import type {HighScoreEntry} from "./highScores";
import {swarmProgressOf} from "./progress";
import {leaderboardOf, scoreDetailsOf} from "./scoreBoards";

const NO_RESULT_REVISION = -1;

export function sendSoloScore(world: World, difficulty: string, {score, wave}: HighScoreEntry): void {
    const board = leaderboardOf(HighScoreMode.Solo, difficulty);
    leaderboardsOf(world).submit(board, score, scoreDetailsOf(wave));
    swarmProgressOf(world).runBoard = board;
}

export function isInMatch(world: World): boolean {
    return isConnectedClient(world) && coopSessionOf(world).role === CoopRole.Matched;
}

export function loadTeamResult(world: World, difficulty: string): void {
    const board = leaderboardOf(HighScoreMode.Coop, difficulty);
    leaderboardsOf(world).refresh(board);
    swarmProgressOf(world).runBoard = board;
}

export function runResultOf(world: World): BoardResult {
    return boardResultOf(world, swarmProgressOf(world).runBoard);
}

export function runResultRevisionOf(world: World): number {
    return swarmProgressOf(world).runBoard === undefined ? NO_RESULT_REVISION : leaderboardsOf(world).revision;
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
