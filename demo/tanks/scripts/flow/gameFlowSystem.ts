import {takeCoopEnded} from "@jsengine/engine/coop";
import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, NetworkServer, PredictedSimulationGroup} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import {loadWorldScene, reloadDataAsset, worldSceneLoading} from "@jsengine/engine/scene";
import {ServerMode, TanksConfig, TanksMode, TanksPhase, TanksRun, TanksRunOptions, TanksState} from "../../generated/resources";
import {BOT_TEAM, Crate, isAlive, NO_PLAYER, Pickup, Shell, Tank, TankRound} from "../components";
import {ShellContacts} from "../shellContacts";
import {currentDifficultyOf, currentStageOf, killScoreMultiplierOf, runArenaOf, stageArenaOf, versusArenaOf, waveBotsOf} from "../campaign";
import {livesGainedAfter, waveClearPointsOf} from "../survival/survivalWaves";
import {isServerHost, isSolo} from "../session";
import {PlayerTankSystem} from "../playerTankSystem";
import {TankBotSystem} from "../bots/tankBotSystem";
import {CrewChoices} from "../online/crewChoices";
import {ModeChoice, TanksCrew} from "../online/onlineComponents";
import {activeScenePathOf, canRetryStage, isPlayPhase, isRunOver, TITLE_SCENE_FILE} from "./runPhases";
import {FIRST_STAGE, runRequestsOf} from "./runTransitions";
import type {TanksRunRequests} from "./runTransitions";
import {killPointsOf, quickClearPointsOf, scaledPointsOf} from "./runScoring";
import {Decal} from "../fx/decals";
import {reportTeamRun} from "../progress/teamRunReport";
import {HitStop} from "../fx/hitStop";
import {KillPopup} from "../fx/killPopups";

const NO_KILLS = 0;
const NO_TIME = 0;
const NO_POINTS = 0;
const NO_PLAYERS = 0;
const ONE_PLAYER = 1;
const NEXT_STAGE = 1;
const NEXT_WAVE = 1;
const NO_DEATHS = 0;
const NO_LIVES = 0;
const NO_GAINED_LIVES = 0;
const NO_DEPLOYED_BOTS = 0;
const CAMPAIGN_RUN = false;
const PLAYER_ROWS = {read: {tank: Tank, owner: GhostOwner}};
const ROUND_ROWS = {read: {round: TankRound}};

function modeChoiceOf(serverMode: ServerMode): number {
    switch (serverMode) {
        case ServerMode.Coop:
            return ModeChoice.Coop;
        case ServerMode.Versus:
            return ModeChoice.Versus;
        case ServerMode.Survival:
            return ModeChoice.Survival;
    }
}

export class TanksGameFlowSystem extends System {
    private _tanks = this.createEntityQuery([Tank]);
    private _playerTanks = this.createEntityQuery([Tank, GhostOwner]);
    private _shells = this.createEntityQuery([Shell]);
    private _crates = this.createEntityQuery([Crate]);
    private _pickups = this.createEntityQuery([Pickup]);
    private _rounds = this.createEntityQuery([TankRound]);
    private _decals = this.createEntityQuery([Decal]);
    private _popups = this.createEntityQuery([KillPopup]);
    private readonly _crews = new CrewChoices(this.createEntityQuery([TanksCrew, GhostOwner]));
    private readonly _countedKills = new Map<number, number>();
    private readonly _ownersAlive = new Map<number, boolean>();
    private _newKills = NO_KILLS;
    private _newDeaths = NO_DEATHS;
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
        const scene = runArenaOf(this.world.resources.get(TanksConfig), state).scene;
        if (this.sceneReady(scene)) this.beginStage(state);
        else this.showScene(scene);
    }

    private followRequests(state: TanksState, requests: TanksRunRequests): void {
        const {start, retry, restartStage, returnToTitle} = requests, coopEnded = takeCoopEnded(this.world);
        requests.start = requests.retry = requests.restartStage = requests.returnToTitle = false;
        if (returnToTitle || coopEnded) this.returnToTitle(state);
        else if (start && state.phase === TanksPhase.Title && !worldSceneLoading(this.world)) this.startChosenRun(state, requests.startStage);
        else if (retry && canRetryStage(state)) this.startRun(state, state.difficulty, CAMPAIGN_RUN, state.stage);
        else if (retry && isRunOver(state.phase)) this.startChosenRun(state, FIRST_STAGE);
        else if (restartStage && isPlayPhase(state.phase)) this.restartStage(state);
    }

    private startChosenRun(state: TanksState, stage: number): void {
        const options = this.world.resources.tryGet(TanksRunOptions);
        this.startRun(state, options?.difficulty ?? state.difficulty, options === undefined ? state.survival : options.run === TanksRun.Survival, stage);
    }

    private startRun(state: TanksState, difficulty: number, survival: boolean, stage: number): void {
        const mode = state.mode;
        reloadDataAsset(this.world, state);
        state.mode = mode;
        state.difficulty = difficulty;
        state.survival = survival;
        state.stage = survival ? FIRST_STAGE : stage;
        if (survival) state.lives = this.world.resources.get(TanksConfig).survival.startLives;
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
        loadWorldScene(this.world, runArenaOf(this.world.resources.get(TanksConfig), state).scene);
    }

    private beginStage(state: TanksState): void {
        state.phase = TanksPhase.Playing;
        state.teamSize = this.teamSizeNow();
        state.stageKills = NO_KILLS;
        state.stageDeaths = NO_DEATHS;
        state.stageTimeMs = state.phaseTimeMs = NO_TIME;
        state.clearPoints = state.quickPoints = NO_POINTS;
        state.stageStartScore = state.score;
        state.stageStartKills = state.kills;
        state.gainedLives = NO_GAINED_LIVES;
        state.waveDeployed = NO_DEPLOYED_BOTS;
        if (state.survival) state.waveBots = waveBotsOf(this.world);
    }

    private teamSizeNow(): number {
        if (!isServerHost(this.world)) return ONE_PLAYER;
        const joined = this.world.resources.get(NetworkServer).connections.length;
        return Math.max(ONE_PLAYER, Math.min(joined, this.world.resources.get(TanksConfig).maxPlayers));
    }

    private play(state: TanksState): void {
        const elapsedMs = this.world.resources.tryGet(HitStop)?.willHoldThisFrame === true ? NO_TIME : this.world.time.deltaTimeMs;
        state.stageTimeMs += elapsedMs;
        state.phaseTimeMs += elapsedMs;
        this.countTeamKills(state);
        this.countTeamDeaths(state);
        if (state.survival && state.lives === NO_LIVES) {
            this.loseRun(state);
            return;
        }
        const winner = this.roundWinner();
        if (winner === BOT_TEAM) this.loseRun(state);
        else if (winner !== NO_PLAYER) this.clearStage(state);
    }

    private countTeamDeaths(state: TanksState): void {
        this._newDeaths = NO_DEATHS;
        this._playerTanks.stream(PLAYER_ROWS).consume(({tank, owner}) => {
            if (tank.playerNumber === NO_PLAYER) return;
            const alive = isAlive(tank), wasAlive = this._ownersAlive.get(owner.connectionId);
            this._ownersAlive.set(owner.connectionId, alive);
            if (wasAlive === true && !alive) this._newDeaths++;
        });
        state.stageDeaths += this._newDeaths;
        if (state.survival) state.lives = Math.max(NO_LIVES, state.lives - this._newDeaths);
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
        state.score += killPointsOf(this.world.resources.get(TanksConfig).scoring, this._newKills, killScoreMultiplierOf(this.world));
    }

    private roundWinner(): number {
        this._winner = NO_PLAYER;
        this._rounds.stream(ROUND_ROWS).consume(({round}) => {
            this._winner = round.winnerPlayer;
        });
        return this._winner;
    }

    private clearStage(state: TanksState): void {
        if (state.survival) {
            this.clearWave(state);
            return;
        }
        const scoring = this.world.resources.get(TanksConfig).scoring, scoreMultiplier = currentDifficultyOf(this.world).scoreMultiplier;
        state.clearPoints = scaledPointsOf(scoring.stageClearPoints, scoreMultiplier);
        state.quickPoints = quickClearPointsOf(scoring, currentStageOf(this.world), state.stageTimeMs, scoreMultiplier);
        state.score += state.clearPoints + state.quickPoints;
        this.endStage(state, TanksPhase.StageClear);
    }

    private clearWave(state: TanksState): void {
        const survival = this.world.resources.get(TanksConfig).survival;
        state.clearPoints = scaledPointsOf(waveClearPointsOf(survival, state.wave), currentDifficultyOf(this.world).scoreMultiplier);
        state.quickPoints = NO_POINTS;
        state.gainedLives = livesGainedAfter(survival, state.wave);
        state.lives += state.gainedLives;
        state.score += state.clearPoints;
        this.endStage(state, TanksPhase.StageClear);
    }

    private endStage(state: TanksState, phase: TanksPhase): void {
        state.phase = phase;
        state.phaseTimeMs = NO_TIME;
        this.clearShells();
    }

    private loseRun(state: TanksState): void {
        this.endStage(state, TanksPhase.GameOver);
        this.reportRun(state);
    }

    private reportRun(state: TanksState): void {
        if (isServerHost(this.world)) reportTeamRun(this.world, state);
    }

    private clearShells(): void {
        commandBufferOf(this.world).destroyQuery(this._shells);
        this.world.resources.tryGet(ShellContacts)?.clear();
    }

    private showStageClear(state: TanksState): void {
        state.phaseTimeMs += this.world.time.deltaTimeMs;
        const config = this.world.resources.get(TanksConfig);
        if (state.survival) {
            if (state.phaseTimeMs < config.survival.intermissionMs) return;
            state.wave += NEXT_WAVE;
            this.loadStage(state);
            return;
        }
        if (state.phaseTimeMs < config.flow.stageClearMs) return;
        if (state.stage + NEXT_STAGE >= config.stages.length) {
            state.phase = TanksPhase.Victory;
            state.phaseTimeMs = NO_TIME;
            this.reportRun(state);
            return;
        }
        state.stage += NEXT_STAGE;
        this.loadStage(state);
    }

    private returnToTitle(state: TanksState): void {
        this.clearField();
        reloadDataAsset(this.world, state);
        loadWorldScene(this.world, TITLE_SCENE_FILE);
    }

    private hostGame(state: TanksState): void {
        if (this.world.resources.get(NetworkServer).connections.length === NO_PLAYERS) {
            this.idle(state);
            return;
        }
        this._idle = false;
        if (!this._modeDecided && !this.decideMode(state)) return;
        if (state.mode === TanksMode.Versus) {
            this.showScene(versusArenaOf(this.world).scene);
            return;
        }
        if (this._crews.takeRetryPress() && isRunOver(state.phase)) this.startRun(state, this.validDifficulty(this._crews.teamChoice().difficulty), state.survival, FIRST_STAGE);
        this.runCampaign(state);
    }

    private idle(state: TanksState): void {
        const config = this.world.resources.get(TanksConfig), versus = config.online.serverMode === ServerMode.Versus;
        if (!this._idle) {
            this._idle = true;
            this._modeDecided = false;
            this._modeWaitMs = NO_TIME;
            this.clearField();
            reloadDataAsset(this.world, state);
            if (versus) this.beginVersus(state);
        }
        this.showScene(versus ? versusArenaOf(this.world).scene : stageArenaOf(config, FIRST_STAGE).scene);
    }

    private decideMode(state: TanksState): boolean {
        const config = this.world.resources.get(TanksConfig), choice = this._crews.teamChoice();
        const stated = choice.modeChoice === ModeChoice.Coop || choice.modeChoice === ModeChoice.Versus || choice.modeChoice === ModeChoice.Survival;
        if (!stated && choice.waitingForReports && this._modeWaitMs < config.online.modeChoiceWaitMs) {
            this._modeWaitMs += this.world.time.deltaTimeMs;
            return false;
        }
        this._modeDecided = true;
        const chosen = stated ? choice.modeChoice : modeChoiceOf(config.online.serverMode);
        if (chosen !== ModeChoice.Versus) {
            state.mode = TanksMode.Coop;
            this.startRun(state, this.validDifficulty(choice.difficulty), chosen === ModeChoice.Survival, FIRST_STAGE);
        } else if (state.mode !== TanksMode.Versus) {
            this.clearField();
            reloadDataAsset(this.world, state);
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
        if (!this.sceneReady(path) && !worldSceneLoading(this.world)) loadWorldScene(this.world, path);
    }

    private sceneReady(path: string): boolean {
        return !worldSceneLoading(this.world) && activeScenePathOf(this.world) === path;
    }

    private clearField(): void {
        const buffer = commandBufferOf(this.world);
        this.clearShells();
        buffer.destroyQuery(this._tanks);
        buffer.destroyQuery(this._crates);
        buffer.destroyQuery(this._pickups);
        buffer.destroyQuery(this._rounds);
        buffer.destroyQuery(this._decals);
        buffer.destroyQuery(this._popups);
        particlesOf(this.world).clear();
        this._countedKills.clear();
        this._ownersAlive.clear();
    }
}
