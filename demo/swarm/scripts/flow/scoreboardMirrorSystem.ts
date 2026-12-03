import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {Ship} from "../player/shipComponents";
import {SwarmScoreboard} from "./flowComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import {spawnSparks} from "../combat/combatEffects";
import {isConnectedClient} from "../session";
import {playGameOverSound} from "../audio/sounds";
import {playWaveStartSoundFor} from "../bosses/bossWaves";
import {SwarmArenaSystem} from "../arena/arena";
import {comboMultiplierOf} from "../fx/killScoring";
import {presentComboTier} from "../fx/popups";
import {startShake} from "../fx/impactFeel";
import type {SystemCtor} from "@jsengine/engine/core";
import {LastInputDeviceSystem} from "../input/inputDevice";

const NO_INTERMISSION_MS = 0;
const UNSHOWN_COMBO = -1;
const SHIP_POSITION_ROWS = {read: {position: LocalPosition}};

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
        return [SwarmArenaSystem, LastInputDeviceSystem];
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
