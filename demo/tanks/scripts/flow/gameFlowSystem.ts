import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {TanksConfig, TanksPhase, TanksRunOptions, TanksState} from "../../generated/config";
import {BOT_TEAM, Crate, NO_PLAYER, Shell, Tank, TankRound} from "../components";
import {TanksEffect} from "../look/lookComponents";
import {ShellContacts} from "../shellContacts";
import {currentDifficultyOf, currentStageOf, freeForAllArenaOf, stageArenaOf} from "../campaign";
import {isServerHost, isSolo} from "../session";
import {PlayerTankSystem} from "../playerTankSystem";
import {TankBotSystem} from "../bots/tankBotSystem";
import {activeScenePathOf, isPlayPhase, isRunOver, TITLE_SCENE_FILE} from "./runPhases";
import {loadSceneLoggingFailures, reloadTanksState, runRequestsOf} from "./runTransitions";
import type {TanksRunRequests} from "./runTransitions";
import {killPointsOf, quickClearPointsOf, scaledPointsOf} from "./runScoring";

const NO_KILLS = 0;
const NO_TIME = 0;
const NO_POINTS = 0;
const NEXT_STAGE = 1;
const OWN_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const ROUND_ROWS = {read: {round: TankRound}};

export class TanksGameFlowSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);
    private _ownedTanks = this.createEntityQuery([Tank, GhostOwner]);
    private _shells = this.createEntityQuery([Shell]);
    private _crates = this.createEntityQuery([Crate]);
    private _rounds = this.createEntityQuery([TankRound]);
    private _effects = this.createEntityQuery([TanksEffect]);
    private _sceneLoading = false;
    private _ownKills = NO_KILLS;
    private _winner = NO_PLAYER;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PlayerTankSystem, TankBotSystem, PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        if (isServerHost(this.world)) {
            this.hostFreeForAll();
            return;
        }
        if (!isSolo(this.world)) return;
        const state = this.world.resources.get(TanksState);
        this.followRequests(state, runRequestsOf(this.world));
        switch (state.phase) {
            case TanksPhase.Starting:
                if (this.sceneReady(stageArenaOf(this.world.resources.get(TanksConfig), state.stage).scene)) this.beginStage(state);
                return;
            case TanksPhase.Playing:
                if (!state.paused) this.play(state);
                return;
            case TanksPhase.StageClear:
                if (!state.paused) this.showStageClear(state);
                return;
        }
    }

    private followRequests(state: TanksState, requests: TanksRunRequests): void {
        const start = requests.start, retry = requests.retry, restartStage = requests.restartStage, returnToTitle = requests.returnToTitle;
        requests.start = requests.retry = requests.restartStage = requests.returnToTitle = false;
        if (returnToTitle) this.returnToTitle(state);
        else if ((start && state.phase === TanksPhase.Title && !this._sceneLoading) || (retry && isRunOver(state.phase))) this.startRun(state);
        else if (restartStage && isPlayPhase(state.phase)) this.restartStage(state);
    }

    private startRun(state: TanksState): void {
        reloadTanksState(this.world, state);
        state.difficulty = this.world.resources.tryGet(TanksRunOptions)?.difficulty ?? state.difficulty;
        this.loadStage(state);
    }

    private restartStage(state: TanksState): void {
        state.score = state.stageStartScore;
        state.kills = state.stageStartKills;
        this.loadStage(state);
    }

    private loadStage(state: TanksState): void {
        this.clearField();
        state.phase = TanksPhase.Starting;
        state.paused = false;
        this.loadScene(stageArenaOf(this.world.resources.get(TanksConfig), state.stage).scene);
    }

    private beginStage(state: TanksState): void {
        state.phase = TanksPhase.Playing;
        state.stageKills = NO_KILLS;
        state.stageTimeMs = state.phaseTimeMs = NO_TIME;
        state.clearPoints = state.quickPoints = NO_POINTS;
        state.stageStartScore = state.score;
        state.stageStartKills = state.kills;
    }

    private play(state: TanksState): void {
        const elapsedMs = this.world.time.deltaTimeMs;
        state.stageTimeMs += elapsedMs;
        state.phaseTimeMs += elapsedMs;
        this.countOwnKills(state);
        const winner = this.roundWinner();
        if (winner === BOT_TEAM) this.endStage(state, TanksPhase.GameOver);
        else if (winner !== NO_PLAYER) this.clearStage(state);
    }

    private countOwnKills(state: TanksState): void {
        this._ownKills = NO_KILLS;
        this._ownedTanks.stream(OWN_ROWS).consume(({tank, owner}) => {
            if (owner.connectionId === NO_GHOST_OWNER && tank.playerNumber !== NO_PLAYER) this._ownKills = tank.kills;
        });
        if (this._ownKills <= state.stageKills) return;
        const newKills = this._ownKills - state.stageKills;
        state.kills += newKills;
        state.score += killPointsOf(this.world.resources.get(TanksConfig).scoring, newKills, currentDifficultyOf(this.world).scoreMultiplier);
        state.stageKills = this._ownKills;
    }

    private roundWinner(): number {
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        return this._winner;
    }

    private clearStage(state: TanksState): void {
        const scoring = this.world.resources.get(TanksConfig).scoring, scoreMultiplier = currentDifficultyOf(this.world).scoreMultiplier;
        state.clearPoints = scaledPointsOf(scoring.stageClearPoints, scoreMultiplier);
        state.quickPoints = quickClearPointsOf(scoring, currentStageOf(this.world), state.stageTimeMs, scoreMultiplier);
        state.score += state.clearPoints + state.quickPoints;
        this.endStage(state, TanksPhase.StageClear);
    }

    private endStage(state: TanksState, phase: TanksPhase): void {
        state.phase = phase;
        state.phaseTimeMs = NO_TIME;
        this.clearShells();
    }

    private clearShells(): void {
        commandBufferOf(this.world).destroyQuery(this._shells);
        this.world.resources.tryGet(ShellContacts)?.clear();
    }

    private showStageClear(state: TanksState): void {
        state.phaseTimeMs += this.world.time.deltaTimeMs;
        const config = this.world.resources.get(TanksConfig);
        if (state.phaseTimeMs < config.flow.stageClearMs) return;
        if (state.stage + NEXT_STAGE >= config.stages.length) {
            state.phase = TanksPhase.Victory;
            state.phaseTimeMs = NO_TIME;
            return;
        }
        state.stage += NEXT_STAGE;
        this.loadStage(state);
    }

    private returnToTitle(state: TanksState): void {
        this.clearField();
        reloadTanksState(this.world, state);
        this.loadScene(TITLE_SCENE_FILE);
    }

    private hostFreeForAll(): void {
        const scene = freeForAllArenaOf(this.world.resources.get(TanksConfig)).scene;
        if (!this.sceneReady(scene) && !this._sceneLoading) this.loadScene(scene);
    }

    private sceneReady(path: string): boolean {
        return !this._sceneLoading && activeScenePathOf(this.world) === path;
    }

    private loadScene(path: string): void {
        this._sceneLoading = true;
        void loadSceneLoggingFailures(this.world, path).finally(() => {
            this._sceneLoading = false;
        });
    }

    private clearField(): void {
        const buffer = commandBufferOf(this.world);
        this.clearShells();
        buffer.destroyQuery(this._tanks);
        buffer.destroyQuery(this._crates);
        buffer.destroyQuery(this._rounds);
        buffer.destroyQuery(this._effects);
    }
}
