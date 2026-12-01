import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {NetworkClient, NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Ship, SwarmScoreboard} from "./components";
import {SwarmPhase, SwarmState} from "./resources";
import {SWARM_CONFIG_FILE, SwarmConfig} from "./config";
import {spawnSparks} from "./combat";
import {isConnectedClient} from "./session";
import {playGameOverSound, playWaveStartSound} from "./sounds";
import {SwarmArenaSystem} from "./arena";
import {SwarmHudSystem} from "./hud";
import type {SystemCtor} from "@jsengine/engine/core";

const SCOREBOARD_PREFAB_FIELD = "SwarmConfig.coop.scoreboard";
const NO_SCOREBOARDS = 0;
const NO_INTERMISSION_MS = 0;
const SCOREBOARD_ROWS = {write: {scoreboard: SwarmScoreboard}};
const SHIP_POSITION_ROWS = {read: {position: LocalPosition}};

function showsState(scoreboard: SwarmScoreboard, state: SwarmState): boolean {
    return scoreboard.phase === state.phase && scoreboard.score === state.score && scoreboard.kills === state.kills
        && scoreboard.wave === state.wave && scoreboard.lives === state.lives && scoreboard.bombs === state.bombs
        && scoreboard.intermissionRemainingMs === state.intermissionRemainingMs && scoreboard.lastClearEarnedBomb === state.lastClearEarnedBomb;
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
            scoreboard.lives = state.lives;
            scoreboard.bombs = state.bombs;
            scoreboard.intermissionRemainingMs = state.intermissionRemainingMs;
            scoreboard.lastClearEarnedBomb = state.lastClearEarnedBomb;
            return undefined;
        });
    }
}

export class ScoreboardMirrorSystem extends System {
    private _scoreboards = this.createEntityQuery([SwarmScoreboard]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _shownPhase: SwarmPhase | undefined;
    private _shownIntermissionMs = NO_INTERMISSION_MS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._scoreboards);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        const scoreboard = this._scoreboards.tryGetSingleton({scoreboard: SwarmScoreboard})?.scoreboard;
        if (scoreboard === undefined) return;
        const state = this.world.resources.get(SwarmState);
        state.phase = scoreboard.phase;
        state.score = scoreboard.score;
        state.kills = scoreboard.kills;
        state.wave = scoreboard.wave;
        state.lives = scoreboard.lives;
        state.bombs = scoreboard.bombs;
        state.intermissionRemainingMs = scoreboard.intermissionRemainingMs;
        state.lastClearEarnedBomb = scoreboard.lastClearEarnedBomb;
        this.presentChanges(state);
        this._shownPhase = state.phase;
        this._shownIntermissionMs = state.intermissionRemainingMs;
    }

    private presentChanges(state: SwarmState): void {
        const shownPhase = this._shownPhase;
        if (shownPhase === undefined) return;
        if (state.phase === SwarmPhase.GameOver && shownPhase !== SwarmPhase.GameOver) this.presentGameOver();
        const waveStarted = this._shownIntermissionMs > NO_INTERMISSION_MS && state.intermissionRemainingMs <= NO_INTERMISSION_MS;
        if (waveStarted && state.phase === SwarmPhase.Playing) playWaveStartSound(this.world);
    }

    private presentGameOver(): void {
        const world = this.world, buffer = commandBufferOf(world), sparks = world.resources.get(SwarmConfig).sparks;
        playGameOverSound(world);
        this._ships.stream(SHIP_POSITION_ROWS).consume(({position}) => {
            spawnSparks(buffer, world, sparks, position.x, position.y, sparks.shipDestroyedCount, sparks.shipDestroyedReachUnits);
        });
    }
}
