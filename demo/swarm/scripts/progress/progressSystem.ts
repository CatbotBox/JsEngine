import {NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {todayText} from "@jsengine/engine/saveData";
import {Boss} from "../bosses/bossComponents";
import {Enemy} from "../enemies/enemyComponents";
import {FIRST_SHIP_MODEL, Ship} from "../player/shipComponents";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../generated/resources";
import type {BossKind} from "../../generated/resources";
import {ShipContactSystem} from "../combat/shipContactSystem";
import {SwarmHudSystem} from "../ui/hud/hud";
import {HighScoreMode} from "./highScores";
import {lowestShipWave} from "./lifetimeStats";
import {isInMatch, loadTeamResult, sendSoloScore, SoloRunWatch} from "./onlineScores";
import {recordHighScore, swarmProgressOf, unlockedNames, unlockOption, UnlockedOption} from "./progress";
import {loadSwarmProgress} from "./progressLoading";
import {difficultyOf} from "../flow/runOptions";
import {isPlayPhase, isNetworked} from "../session";
import {recordRun} from "./runRecording";
import {NO_WAVE_CLEARED, RunTracker} from "./runTracker";
import type {TeamCounts} from "./runTracker";
import {countsEveryRun, isUnlocked, unlockConditionMet} from "./unlocks";
import type {Unlockable, UnlockObservation} from "./unlocks";

const MIN_RECORDED_SCORE = 1;
const NO_HIT_POINTS = 0;
const NO_DIFFICULTY = "";
const UNKNOWN_SHIP = "";
const NO_COUNT = 0;
const FEWEST_TEAM_PLAYERS = 2;
const BOSS_ROWS = {read: {boss: Boss, enemy: Enemy}};
const SHIP_ROWS = {read: {ship: Ship}, optional: {owner: GhostOwner}};

export class SwarmProgressSystem extends System {
    private _bosses = this.createEntityQuery([Boss, Enemy]);
    private _ships = this.createEntityQuery([Ship]);
    private _liveBosses = new Set<BossKind>();
    private _bossesLiveLastTick = new Set<BossKind>();
    private readonly _seen: UnlockObservation = {
        playing: false, wave: 0, difficulty: NO_DIFFICULTY, bestCombo: NO_COUNT, totalKills: NO_COUNT, lowestShipWave: NO_COUNT,
        waveClearedUnhurt: NO_WAVE_CLEARED, waveClearedWithoutBombs: NO_WAVE_CLEARED, defeatedBosses: new Set(),
    };
    private readonly _tracker = new RunTracker();
    private readonly _soloRun = new SoloRunWatch();
    private readonly _team: TeamCounts = {hitsTaken: NO_COUNT, bombsDropped: NO_COUNT};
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
        this.gatherShips();
        this.observe(state, config);
        this.followRun(state, config);
        this._soloRun.follow(this.world, state);
        if (isPlayPhase(state.phase)) {
            this._sawPlay = true;
            progress.newHighScore = undefined;
            progress.runBoard = undefined;
        }
        if (!state.customRun) this.unlockReached(config);
        if (state.phase === SwarmPhase.GameOver && this._sawPlay) {
            this._sawPlay = false;
            this.record(state, config);
        }
        if (!isPlayPhase(state.phase)) this.recordFinishedRun();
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

    private followRun(state: SwarmState, config: SwarmConfig): void {
        const seen = this._seen, tracker = this._tracker, stats = swarmProgressOf(this.world).stats;
        const ending = state.phase === SwarmPhase.GameOver && tracker.run !== undefined;
        if (!state.customRun && (seen.playing || ending)) {
            tracker.follow(state, this.localShipName(config), difficultyOf(this.world).earnsMedals, this._team, seen.defeatedBosses);
        }
        seen.bestCombo = tracker.run?.bestCombo ?? NO_COUNT;
        seen.totalKills = stats.kills + (tracker.run?.kills ?? NO_COUNT);
        seen.lowestShipWave = lowestShipWave(stats, config.shipModels, tracker.run);
        seen.waveClearedUnhurt = tracker.waveClearedUnhurt;
        seen.waveClearedWithoutBombs = tracker.waveClearedWithoutBombs;
    }

    private recordFinishedRun(): void {
        const run = this._tracker.finish();
        if (run !== undefined) recordRun(this.world, run);
    }

    private unlockReached(config: SwarmConfig): void {
        this.unlockReachedOf(UnlockedOption.Ship, config.shipModels);
        this.unlockReachedOf(UnlockedOption.Difficulty, config.difficulties);
        this.unlockReachedMedals(config);
    }

    private unlockReachedOf(option: UnlockedOption, options: readonly Unlockable[]): void {
        const names = unlockedNames(swarmProgressOf(this.world).unlocks, option);
        for (const each of options) this.unlockIfReached(option, each, names);
    }

    private unlockReachedMedals(config: SwarmConfig): void {
        const names = unlockedNames(swarmProgressOf(this.world).unlocks, UnlockedOption.Medal), everyMedalCounts = this._tracker.run?.earnsMedals !== false;
        for (const medal of config.medals) if (everyMedalCounts || countsEveryRun(medal.unlock)) this.unlockIfReached(UnlockedOption.Medal, medal, names);
    }

    private unlockIfReached(option: UnlockedOption, each: Unlockable, names: ReadonlySet<string>): void {
        if (!isUnlocked(each, names) && unlockConditionMet(each.unlock, this._seen)) this.unlock(option, each.name);
    }

    private unlock(option: UnlockedOption, name: string): void {
        if (unlockOption(this.world, option, name)) swarmProgressOf(this.world).notices.push({option, name});
    }

    private record(state: SwarmState, config: SwarmConfig): void {
        const difficulty = config.difficulties[state.difficulty];
        if (difficulty === undefined || state.customRun || state.score < MIN_RECORDED_SCORE) return;
        const mode = isNetworked(this.world) ? HighScoreMode.Coop : HighScoreMode.Solo;
        const entry = {score: state.score, wave: state.wave, ship: this.localShipName(config), bestCombo: state.bestCombo, date: todayText(this.world)};
        recordHighScore(this.world, mode, difficulty.name, entry, config.hud.highScores.tableSize);
        if (this._soloRun.counts) sendSoloScore(this.world, difficulty.name, entry);
        if (this.isInTeam()) loadTeamResult(this.world, difficulty.name);
    }

    private isInTeam(): boolean {
        return isInMatch(this.world) && this._ships.entityCountIncludingDisabled() >= FEWEST_TEAM_PLAYERS;
    }

    private localShipName(config: SwarmConfig): string {
        return config.shipModels[this._localModel]?.name ?? UNKNOWN_SHIP;
    }

    private gatherShips(): void {
        this._localOwner = localGhostOwnerOf(this.world);
        this._localModel = this.world.resources.tryGet(SwarmRunOptions)?.ship ?? FIRST_SHIP_MODEL;
        this._team.hitsTaken = NO_COUNT;
        this._team.bombsDropped = NO_COUNT;
        this._ships.stream(SHIP_ROWS).consume(({ship, owner}) => {
            this._team.hitsTaken += ship.hitsTaken;
            this._team.bombsDropped += ship.bombsDropped;
            if ((owner?.connectionId ?? NO_GHOST_OWNER) === this._localOwner) this._localModel = ship.model;
        });
    }
}
