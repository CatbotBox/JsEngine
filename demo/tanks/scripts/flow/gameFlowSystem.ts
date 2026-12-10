import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer, PredictedSimulationGroup} from "@jsengine/engine/network";
import {ServerMode, TanksConfig, TanksMode, TanksPhase, TanksRunOptions, TanksState} from "../../generated/config";
import {BOT_TEAM, Crate, NO_PLAYER, Pickup, Shell, Tank, TankRound} from "../components";
import {TanksEffect} from "../look/lookComponents";
import {ShellContacts} from "../shellContacts";
import {currentDifficultyOf, currentStageOf, freeForAllArenaOf, stageArenaOf} from "../campaign";
import {isServerHost, isSolo} from "../session";
import {PlayerTankSystem} from "../playerTankSystem";
import {TankBotSystem} from "../bots/tankBotSystem";
import {CrewChoices} from "../online/crewChoices";
import {ModeChoice, TanksCrew} from "../online/onlineComponents";
import {activeScenePathOf, isPlayPhase, isRunOver, TITLE_SCENE_FILE} from "./runPhases";
import {loadSceneLoggingFailures, reloadTanksState, runRequestsOf} from "./runTransitions";
import type {TanksRunRequests} from "./runTransitions";
import {killPointsOf, quickClearPointsOf, scaledPointsOf} from "./runScoring";

const NO_KILLS = 0;
const NO_TIME = 0;
const NO_POINTS = 0;
const NO_PLAYERS = 0;
const ONE_PLAYER = 1;
const NEXT_STAGE = 1;
const FIRST_STAGE = 0;
const PLAYER_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const ROUND_ROWS = {read: {round: TankRound}};

export class TanksGameFlowSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);
    private _playerTanks = this.createEntityQuery([Tank, GhostOwner]);
    private _shells = this.createEntityQuery([Shell]);
    private _crates = this.createEntityQuery([Crate]);
    private _pickups = this.createEntityQuery([Pickup]);
    private _rounds = this.createEntityQuery([TankRound]);
    private _effects = this.createEntityQuery([TanksEffect]);
    private readonly _crews = new CrewChoices(this.createEntityQuery([TanksCrew, GhostOwner]));
    private readonly _countedKills = new Map<number, number>();
    private _sceneLoading = false;
    private _sceneLoads = 0;
    private _newKills = NO_KILLS;
    private _winner = NO_PLAYER;
    private _idle = false;
    private _modeDecided = false;
    private _modeWaitMs = NO_TIME;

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
        const state = this.world.resources.get(TanksState);
        if (isServerHost(this.world)) {
            this.hostGame(state);
            return;
        }
        if (!isSolo(this.world)) return;
        this.followRequests(state, runRequestsOf(this.world));
        this.runCampaign(state);
    }

    private runCampaign(state: TanksState): void {
        switch (state.phase) {
            case TanksPhase.Starting:
                this.startStageWhenShown(state);
                return;
            case TanksPhase.Playing:
                if (!state.paused) this.play(state);
                return;
            case TanksPhase.StageClear:
                if (!state.paused) this.showStageClear(state);
                return;
        }
    }

    private startStageWhenShown(state: TanksState): void {
        const scene = stageArenaOf(this.world.resources.get(TanksConfig), state.stage).scene;
        if (this.sceneReady(scene)) this.beginStage(state);
        else this.showScene(scene);
    }

    private followRequests(state: TanksState, requests: TanksRunRequests): void {
        const start = requests.start, retry = requests.retry, restartStage = requests.restartStage, returnToTitle = requests.returnToTitle;
        requests.start = requests.retry = requests.restartStage = requests.returnToTitle = false;
        if (returnToTitle) this.returnToTitle(state);
        else if ((start && state.phase === TanksPhase.Title && !this._sceneLoading) || (retry && isRunOver(state.phase))) this.startRun(state, this.world.resources.tryGet(TanksRunOptions)?.difficulty ?? state.difficulty);
        else if (restartStage && isPlayPhase(state.phase)) this.restartStage(state);
    }

    private startRun(state: TanksState, difficulty: number): void {
        const mode = state.mode;
        reloadTanksState(this.world, state);
        state.mode = mode;
        state.difficulty = difficulty;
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
        state.teamSize = this.teamSizeNow();
        state.stageKills = NO_KILLS;
        state.stageTimeMs = state.phaseTimeMs = NO_TIME;
        state.clearPoints = state.quickPoints = NO_POINTS;
        state.stageStartScore = state.score;
        state.stageStartKills = state.kills;
    }

    private teamSizeNow(): number {
        if (!isServerHost(this.world)) return ONE_PLAYER;
        const joined = this.world.resources.get(NetworkServer).connections.length;
        return Math.max(ONE_PLAYER, Math.min(joined, this.world.resources.get(TanksConfig).maxPlayers));
    }

    private play(state: TanksState): void {
        const elapsedMs = this.world.time.deltaTimeMs;
        state.stageTimeMs += elapsedMs;
        state.phaseTimeMs += elapsedMs;
        this.countTeamKills(state);
        const winner = this.roundWinner();
        if (winner === BOT_TEAM) this.endStage(state, TanksPhase.GameOver);
        else if (winner !== NO_PLAYER) this.clearStage(state);
    }

    private countTeamKills(state: TanksState): void {
        this._newKills = NO_KILLS;
        this._playerTanks.stream(PLAYER_ROWS).consume(({tank, owner}) => {
            if (tank.playerNumber === NO_PLAYER) return;
            const counted = this._countedKills.get(owner.connectionId) ?? NO_KILLS;
            if (tank.kills === counted) return;
            if (tank.kills > counted) this._newKills += tank.kills - counted;
            this._countedKills.set(owner.connectionId, tank.kills);
        });
        if (this._newKills === NO_KILLS) return;
        state.kills += this._newKills;
        state.stageKills += this._newKills;
        state.score += killPointsOf(this.world.resources.get(TanksConfig).scoring, this._newKills, currentDifficultyOf(this.world).scoreMultiplier);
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

    private hostGame(state: TanksState): void {
        if (this.world.resources.get(NetworkServer).connections.length === NO_PLAYERS) {
            this.idle(state);
            return;
        }
        this._idle = false;
        if (!this._modeDecided && !this.decideMode(state)) return;
        if (state.mode === TanksMode.Versus) {
            this.showScene(freeForAllArenaOf(this.world.resources.get(TanksConfig)).scene);
            return;
        }
        if (this._crews.takeRetryPress() && isRunOver(state.phase)) this.startRun(state, this.validDifficulty(this._crews.teamChoice().difficulty));
        this.runCampaign(state);
    }

    private idle(state: TanksState): void {
        const config = this.world.resources.get(TanksConfig), versus = config.online.serverMode === ServerMode.Versus;
        if (!this._idle) {
            this._idle = true;
            this._modeDecided = false;
            this._modeWaitMs = NO_TIME;
            this.clearField();
            reloadTanksState(this.world, state);
            if (versus) this.beginVersus(state);
        }
        this.showScene(versus ? freeForAllArenaOf(config).scene : stageArenaOf(config, FIRST_STAGE).scene);
    }

    private decideMode(state: TanksState): boolean {
        const config = this.world.resources.get(TanksConfig), choice = this._crews.teamChoice();
        const stated = choice.modeChoice === ModeChoice.Coop || choice.modeChoice === ModeChoice.Versus;
        if (!stated && choice.waitingForReports && this._modeWaitMs < config.online.modeChoiceWaitMs) {
            this._modeWaitMs += this.world.time.deltaTimeMs;
            return false;
        }
        this._modeDecided = true;
        const versus = choice.modeChoice === ModeChoice.Versus || (choice.modeChoice !== ModeChoice.Coop && config.online.serverMode === ServerMode.Versus);
        if (!versus) {
            state.mode = TanksMode.Coop;
            this.startRun(state, this.validDifficulty(choice.difficulty));
        } else if (state.mode !== TanksMode.Versus) {
            this.clearField();
            reloadTanksState(this.world, state);
            this.beginVersus(state);
        }
        return true;
    }

    private validDifficulty(difficulty: number): number {
        const config = this.world.resources.get(TanksConfig);
        return config.difficulties[difficulty] === undefined ? this.world.resources.get(TanksState).difficulty : difficulty;
    }

    private beginVersus(state: TanksState): void {
        state.mode = TanksMode.Versus;
        state.phase = TanksPhase.Playing;
    }

    private showScene(path: string): void {
        if (!this.sceneReady(path) && !this._sceneLoading) this.loadScene(path);
    }

    private sceneReady(path: string): boolean {
        return !this._sceneLoading && activeScenePathOf(this.world) === path;
    }

    private loadScene(path: string): void {
        const load = ++this._sceneLoads;
        this._sceneLoading = true;
        void loadSceneLoggingFailures(this.world, path).finally(() => {
            if (load === this._sceneLoads) this._sceneLoading = false;
        });
    }

    private clearField(): void {
        const buffer = commandBufferOf(this.world);
        this.clearShells();
        buffer.destroyQuery(this._tanks);
        buffer.destroyQuery(this._crates);
        buffer.destroyQuery(this._pickups);
        buffer.destroyQuery(this._rounds);
        buffer.destroyQuery(this._effects);
        this._countedKills.clear();
    }
}
