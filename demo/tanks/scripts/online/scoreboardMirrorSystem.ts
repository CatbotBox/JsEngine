import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {TanksState} from "../../generated/config";
import {isConnectedClient} from "../session";
import {HudSystem} from "../hud/hudSystem";
import {TanksProgressSystem} from "../progress/progressSystem";
import {TanksResultsMenuSystem} from "../ui/results/resultsMenuSystem";
import {TanksScoreboard} from "./onlineComponents";

const NO_TIME = 0;

export class ScoreboardMirrorSystem extends System {
    private _scoreboards = this.createEntityQuery([TanksScoreboard]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [HudSystem, TanksProgressSystem, TanksResultsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(TanksState);
        this.requireAnyForUpdate(this._scoreboards);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        const scoreboard = this._scoreboards.tryGetSingleton({scoreboard: TanksScoreboard})?.scoreboard;
        if (scoreboard === undefined) return;
        const state = this.world.resources.get(TanksState);
        const phaseChanged = scoreboard.phase !== state.phase || scoreboard.stage !== state.stage || scoreboard.wave !== state.wave;
        state.mode = scoreboard.mode;
        state.phase = scoreboard.phase;
        state.stage = scoreboard.stage;
        state.difficulty = scoreboard.difficulty;
        state.score = scoreboard.score;
        state.kills = scoreboard.kills;
        state.stageKills = scoreboard.stageKills;
        state.teamSize = scoreboard.teamSize;
        state.clearPoints = scoreboard.clearPoints;
        state.quickPoints = scoreboard.quickPoints;
        state.survival = scoreboard.survival;
        state.wave = scoreboard.wave;
        state.lives = scoreboard.lives;
        state.waveBots = scoreboard.waveBots;
        state.gainedLives = scoreboard.gainedLives;
        state.phaseTimeMs = phaseChanged ? NO_TIME : state.phaseTimeMs + this.world.time.deltaTimeMs;
    }
}
