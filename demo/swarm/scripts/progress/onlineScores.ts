import type {World} from "@jsengine/engine/core";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import type {SwarmState} from "../../generated/config";
import {isNetworked, isPlayPhase} from "../session";
import {runSettingsAreCustom} from "../ui/settings/runSettings";
import type {HighScoreEntry} from "./highScores";

const SOLO_GROUP = "solo";

export function soloLeaderboardOf(difficulty: string): LeaderboardKey {
    return {group: SOLO_GROUP, board: difficulty};
}

export function sendSoloScore(world: World, difficulty: string, {score, wave}: HighScoreEntry): void {
    leaderboardsOf(world).submit(soloLeaderboardOf(difficulty), score, {wave});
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
