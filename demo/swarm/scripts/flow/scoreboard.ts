import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {NetworkClient, NetworkServer} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Ship, SwarmScoreboard} from "../components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {spawnSparks} from "../combat/combat";
import {isConnectedClient, SWARM_CONFIG_FILE} from "../session";
import {playGameOverSound} from "../audio/sounds";
import {playWaveStartSoundFor} from "../bosses/bosses";
import {SwarmArenaSystem} from "../arena/arena";
import {comboMultiplierOf, presentComboTier, startShake} from "../fx/feel";
import {SwarmHudSystem} from "../ui/hud/hud";
import type {SystemCtor} from "@jsengine/engine/core";

const SCOREBOARD_PREFAB_FIELD = "SwarmConfig.coop.scoreboard";
const NO_SCOREBOARDS = 0;
const NO_INTERMISSION_MS = 0;
const UNSHOWN_COMBO = -1;
const SCOREBOARD_ROWS = {write: {scoreboard: SwarmScoreboard}};
const SHIP_POSITION_ROWS = {read: {position: LocalPosition}};

function wholeSecondsMsOf(ms: number): number {
    return Math.floor(ms / MS_PER_SECOND) * MS_PER_SECOND;
}

function showsState(scoreboard: SwarmScoreboard, state: SwarmState): boolean {
    return scoreboard.phase === state.phase && scoreboard.score === state.score && scoreboard.kills === state.kills
        && scoreboard.wave === state.wave && scoreboard.startWave === state.startWave && scoreboard.lives === state.lives && scoreboard.bombs === state.bombs
        && scoreboard.intermissionRemainingMs === state.intermissionRemainingMs && scoreboard.lastClearEarnedBomb === state.lastClearEarnedBomb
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

export class ScoreboardMirrorSystem extends System {
    private _scoreboards = this.createEntityQuery([SwarmScoreboard]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _shownPhase: SwarmPhase | undefined;
    private _shownIntermissionMs = NO_INTERMISSION_MS;
    private _shownCombo = UNSHOWN_COMBO;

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
        state.startWave = scoreboard.startWave;
        state.lives = scoreboard.lives;
        state.bombs = scoreboard.bombs;
        state.intermissionRemainingMs = scoreboard.intermissionRemainingMs;
        state.lastClearEarnedBomb = scoreboard.lastClearEarnedBomb;
        state.combo = scoreboard.combo;
        state.bestCombo = scoreboard.bestCombo;
        state.runTimeMs = scoreboard.runTimeMs;
        state.rerolls = scoreboard.rerolls;
        state.difficulty = scoreboard.difficulty;
        this.presentChanges(state);
        this._shownPhase = state.phase;
        this._shownIntermissionMs = state.intermissionRemainingMs;
        this._shownCombo = state.combo;
    }

    private presentChanges(state: SwarmState): void {
        const shownPhase = this._shownPhase;
        if (shownPhase === undefined) return;
        if (state.phase === SwarmPhase.GameOver && shownPhase !== SwarmPhase.GameOver) this.presentGameOver(state);
        const combo = this.world.resources.get(SwarmConfig).feel.combo;
        const multiplier = comboMultiplierOf(state.combo, combo);
        if (this._shownCombo !== UNSHOWN_COMBO && multiplier > comboMultiplierOf(this._shownCombo, combo)) presentComboTier(this.world, state.combo, multiplier);
        const waveStarted = this._shownIntermissionMs > NO_INTERMISSION_MS && state.intermissionRemainingMs <= NO_INTERMISSION_MS;
        if (waveStarted && state.phase === SwarmPhase.Playing) playWaveStartSoundFor(this.world, state.wave);
    }

    private presentGameOver(state: SwarmState): void {
        const world = this.world, buffer = commandBufferOf(world), config = world.resources.get(SwarmConfig), sparks = config.sparks;
        startShake(state, config.feel.shake.gameOver);
        playGameOverSound(world);
        this._ships.stream(SHIP_POSITION_ROWS).consume(({position}) => {
            spawnSparks(buffer, world, sparks, position.x, position.y, sparks.shipDestroyedCount, sparks.shipDestroyedReachUnits);
        });
    }
}
