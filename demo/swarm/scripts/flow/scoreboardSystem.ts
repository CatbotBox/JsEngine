import {commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {SwarmScoreboard} from "./flowComponents";
import {SwarmConfig, SwarmState} from "../../generated/config";
import {SWARM_CONFIG_FILE} from "../session";
import {SwarmHudSystem} from "../ui/hud/hud";
import type {SystemCtor} from "@jsengine/engine/core";

const SCOREBOARD_PREFAB_FIELD = "SwarmConfig.coop.scoreboard";
const NO_SCOREBOARDS = 0;
const SCOREBOARD_ROWS = {write: {scoreboard: SwarmScoreboard}};

function wholeSecondsMsOf(ms: number): number {
    return Math.floor(ms / MS_PER_SECOND) * MS_PER_SECOND;
}

function showsState(scoreboard: SwarmScoreboard, state: SwarmState): boolean {
    return scoreboard.phase === state.phase && scoreboard.score === state.score && scoreboard.kills === state.kills
        && scoreboard.wave === state.wave && scoreboard.startWave === state.startWave && scoreboard.lives === state.lives && scoreboard.bombs === state.bombs
        && scoreboard.customRun === state.customRun && scoreboard.intermissionRemainingMs === state.intermissionRemainingMs && scoreboard.lastClearEarnedBomb === state.lastClearEarnedBomb
        && scoreboard.combo === state.combo && scoreboard.bestCombo === state.bestCombo && scoreboard.runTimeMs === wholeSecondsMsOf(state.runTimeMs)
        && scoreboard.rerolls === state.rerolls && scoreboard.difficulty === state.difficulty;
}

export class ScoreboardSystem extends System {
    private _scoreboards = this.createEntityQuery([SwarmScoreboard]);
    private _state!: SwarmState;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmHudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        if (this._scoreboards.entityCountIncludingDisabled() === NO_SCOREBOARDS) {
            const prefab = requirePrefab(this.world.resources.get(SwarmConfig).coop.scoreboard, SCOREBOARD_PREFAB_FIELD, SWARM_CONFIG_FILE);
            this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab);
            return;
        }
        this._state = this.world.resources.get(SwarmState);
        this._scoreboards.stream(SCOREBOARD_ROWS).consume(({scoreboard}) => {
            const state = this._state;
            if (showsState(scoreboard, state)) return Unchanged;
            scoreboard.phase = state.phase;
            scoreboard.score = state.score;
            scoreboard.kills = state.kills;
            scoreboard.wave = state.wave;
            scoreboard.startWave = state.startWave;
            scoreboard.customRun = state.customRun;
            scoreboard.lives = state.lives;
            scoreboard.bombs = state.bombs;
            scoreboard.intermissionRemainingMs = state.intermissionRemainingMs;
            scoreboard.lastClearEarnedBomb = state.lastClearEarnedBomb;
            scoreboard.combo = state.combo;
            scoreboard.bestCombo = state.bestCombo;
            scoreboard.runTimeMs = wholeSecondsMsOf(state.runTimeMs);
            scoreboard.rerolls = state.rerolls;
            scoreboard.difficulty = state.difficulty;
            return undefined;
        });
    }
}
