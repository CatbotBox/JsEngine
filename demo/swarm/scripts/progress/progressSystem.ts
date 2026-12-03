import {NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Boss} from "../bosses/bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {FIRST_SHIP_MODEL, Ship} from "../player/shipComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../generated/config";
import type {BossKind} from "../../generated/config";
import {ShipContactSystem} from "../combat/shipContactSystem";
import {SwarmHudSystem} from "../ui/hud/hud";
import {HighScoreMode} from "./highScores";
import {recordHighScore, swarmProgressOf, unlockOption, UnlockedOption} from "./progress";
import {loadSwarmProgress} from "./progressLoading";
import {isPlayPhase, isNetworked} from "../session";
import {isDifficultyUnlocked, isShipUnlocked, unlockConditionMet} from "./unlocks";
import type {UnlockObservation} from "./unlocks";
import {todayText} from "./calendarDate";

const MIN_RECORDED_SCORE = 1;
const NO_HIT_POINTS = 0;
const NO_DIFFICULTY = "";
const UNKNOWN_SHIP = "";
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};
const SHIP_ROWS = {read: {ship: Ship}, optional: {owner: GhostOwner}};

export class SwarmProgressSystem extends System {
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _ships = this.createEntityQuery([Ship]);
    private _liveBosses = new Set<BossKind>();
    private _bossesLiveLastTick = new Set<BossKind>();
    private readonly _seen: UnlockObservation = {playing: false, wave: 0, difficulty: NO_DIFFICULTY, defeatedBosses: new Set()};
    private _sawPlay = false;
    private _localOwner = NO_GHOST_OWNER;
    private _localModel = FIRST_SHIP_MODEL;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SwarmHudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        loadSwarmProgress(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), config = this.world.resources.get(SwarmConfig), progress = swarmProgressOf(this.world);
        this.observe(state, config);
        if (isPlayPhase(state.phase)) {
            this._sawPlay = true;
            progress.newHighScore = undefined;
        }
        if (state.startWave === progress.shippedFirstWave) this.unlockReached(config);
        if (state.phase === SwarmPhase.GameOver && this._sawPlay) {
            this._sawPlay = false;
            this.record(state, config);
        }
        if (state.phase === SwarmPhase.Title) progress.notices.length = 0;
    }

    private observe(state: SwarmState, config: SwarmConfig): void {
        const seen = this._seen, playing = state.phase === SwarmPhase.Playing;
        seen.playing = isPlayPhase(state.phase);
        seen.wave = state.wave;
        seen.difficulty = config.difficulties[state.difficulty]?.name ?? NO_DIFFICULTY;
        seen.defeatedBosses.clear();
        this._liveBosses.clear();
        this._bosses.stream(BOSS_ROWS).consume(({boss, enemy}) => {
            if (enemy.hitPoints > NO_HIT_POINTS) this._liveBosses.add(boss.kind);
        });
        if (playing) for (const kind of this._bossesLiveLastTick) if (!this._liveBosses.has(kind)) seen.defeatedBosses.add(kind);
        const swap = this._bossesLiveLastTick;
        this._bossesLiveLastTick = this._liveBosses;
        this._liveBosses = swap;
        if (!playing) this._bossesLiveLastTick.clear();
    }

    private unlockReached(config: SwarmConfig): void {
        const unlocks = swarmProgressOf(this.world).unlocks, models = config.shipModels, difficulties = config.difficulties;
        for (let index = 0; index < models.length; index++) {
            if (!isShipUnlocked(config, unlocks, index) && unlockConditionMet(models[index].unlock, this._seen)) this.unlock(UnlockedOption.Ship, models[index].name);
        }
        for (let index = 0; index < difficulties.length; index++) {
            if (!isDifficultyUnlocked(config, unlocks, index) && unlockConditionMet(difficulties[index].unlock, this._seen)) this.unlock(UnlockedOption.Difficulty, difficulties[index].name);
        }
    }

    private unlock(option: UnlockedOption, name: string): void {
        if (unlockOption(this.world, option, name)) swarmProgressOf(this.world).notices.push({option, name});
    }

    private record(state: SwarmState, config: SwarmConfig): void {
        const difficulty = config.difficulties[state.difficulty];
        if (difficulty === undefined || state.score < MIN_RECORDED_SCORE) return;
        const mode = isNetworked(this.world) ? HighScoreMode.Coop : HighScoreMode.Solo;
        const ship = config.shipModels[this.localShipModel()]?.name ?? UNKNOWN_SHIP;
        const entry = {score: state.score, wave: state.wave, ship, bestCombo: state.bestCombo, date: todayText()};
        recordHighScore(this.world, mode, difficulty.name, entry, config.hud.highScores.tableSize);
    }

    private localShipModel(): number {
        this._localOwner = localGhostOwnerOf(this.world);
        this._localModel = this.world.resources.tryGet(SwarmRunOptions)?.ship ?? FIRST_SHIP_MODEL;
        this._ships.stream(SHIP_ROWS).consume(({ship, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) === this._localOwner) this._localModel = ship.model;
        });
        return this._localModel;
    }
}
