import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, Resource, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor, World} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Ghost, GhostOwner, PredictedSimulationGroup} from "@jsengine/engine/network";
import {DataAssets, dataAssetPathOf, SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {BombShockwave, Bullet, Enemy, EnemyShot, NO_RUN_OPTION_CHOICE, ScorePopup, Ship, ShipCommand, Spark, SwarmEffect, SwarmHud, SwarmPauseMenu, SwarmSettingsMenu} from "../components";
import {SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../generated/config";
import {isPlayPhase, isServerHost, presentsEffects, simulationStepMs} from "../session";
import {countDownQuitConfirm, disarmQuitConfirm, quitConfirmArmed, quitsWithConfirm, SwarmQuitConfirm} from "./quitConfirm";
import {playUiConfirmSound, playUiNavigateSound} from "../audio/sounds";
import {shipLoadoutOf, teamLoadoutOf} from "../augments/augments";
import {difficultyAt, isDifficulty, shipModelAt} from "./runOptions";
import {KillEffects} from "../fx/feel";
import {PlayerShipSystem} from "../player/players";
import {ShipCommandSystem} from "../player/ship";
import {SwarmUiDisplaySystem} from "../ui/settings/uiDisplay";
import {titleChoiceUnlocked} from "../ui/title/titleMenu";

export const TITLE_SCENE_FILE = "scenes/title.scene.json";

const STATE_FILE = "assets/state.asset.json";
const GAMEPLAY_SCENE_FILE = "scenes/main.scene.json";
const NO_FIRE_COOLDOWN_MS = 0;
const NO_BOMBS = 0;
const NO_WAIT_MS = 0;
const NO_CONNECTION = Number.POSITIVE_INFINITY;
const RESTART_ROWS = {write: {command: ShipCommand}};
const START_ROWS = {write: {ship: Ship}};
const CHOICE_ROWS = {read: {command: ShipCommand}};
const DIFFICULTY_ROWS = {read: {command: ShipCommand, owner: GhostOwner}};

export class SwarmRunRequests extends Resource {
    public restart = false;
    public returnToTitle = false;
}

export function reloadSwarmState(world: World, state: SwarmState): void {
    const path = dataAssetPathOf(state);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`SwarmState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
}

export function loadSceneLoggingFailures(world: World, path: string): Promise<void> {
    return world.resources.get(SceneLoader).load(path)
        .then(() => undefined)
        .catch(error => {
            if (!(error instanceof SceneLoadCancelledError)) console.error(`Swarm could not load the scene ${path}`, error);
        });
}

export class SwarmControlSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _pauseMenus = this.createEntityQuery([SwarmPauseMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmUiDisplaySystem, ShipCommandSystem, PlayerShipSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        if ((input.actionPressed(this._actions.quit) && !this.escapeOwnedByMenus(input)) || this.confirmsQuit(input)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.toggleHud) && !this.cyclesTitleScores(input)) this.toggleHud();
    }

    private confirmsQuit(input: Input): boolean {
        const confirm = this.world.resources.getOrCreate(SwarmQuitConfirm);
        const state = this.world.resources.tryGet(SwarmState), config = this.world.resources.tryGet(SwarmConfig);
        if (state === undefined || config === undefined || !quitsWithConfirm(state.phase) || this._settingsMenus.hasEntity()) {
            disarmQuitConfirm(confirm);
            return false;
        }
        countDownQuitConfirm(confirm, this.world.time.deltaTimeMs);
        if (!input.actionPressed(this._actions.back)) return false;
        if (quitConfirmArmed(this.world)) return true;
        confirm.remainingMs = config.hud.quitConfirm.windowMs;
        playUiNavigateSound(this.world);
        return false;
    }

    private cyclesTitleScores(input: Input): boolean {
        return this.world.resources.tryGet(SwarmState)?.phase === SwarmPhase.Title && input.actionPressed(this._actions.cycleHighScores);
    }

    private escapeOwnedByMenus(input: Input): boolean {
        if (this._settingsMenus.hasEntity() && input.actionPressed(this._actions.closeSettings)) return true;
        if (!input.actionPressed(this._actions.pause)) return false;
        const state = this.world.resources.tryGet(SwarmState);
        return this._pauseMenus.hasEntity() || (state !== undefined && isPlayPhase(state.phase));
    }

    private toggleHud(): void {
        const hud = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.hud ?? NULL_ENTITY;
        if (hud !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(hud, !this.world.entityManager.isEnabled(hud));
    }
}

export class SwarmGameFlowSystem extends System {
    private _enemies = this.createEntityQuery([Enemy]);
    private _bullets = this.createEntityQuery([Bullet]);
    private _sparks = this.createEntityQuery([Spark]);
    private _shockwaves = this.createEntityQuery([BombShockwave]);
    private _effects = this.createEntityQuery([SwarmEffect]);
    private _enemyShots = this.createEntityQuery([EnemyShot]);
    private _popups = this.createEntityQuery([ScorePopup]);
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _commands = this.createEntityQuery([Ship, ShipCommand]);
    private _ships = this.createEntityQuery([Ship]);
    private _players = this.createEntityQuery([Ship, Ghost]);
    private _playerCommands = this.createEntityQuery([Ship, ShipCommand, Ghost]);
    private _actions!: ProjectInputActions;
    private _sceneLoading = false;
    private _restartRequested = false;
    private _everyShipChose = true;
    private _startingWaitMs = NO_WAIT_MS;
    private _firstConnection = NO_CONNECTION;
    private _firstDifficulty = NO_RUN_OPTION_CHOICE;
    private _shipLivesAdded = 0;
    private _assignsOptionShip = false;
    private _optionShip = 0;
    private _config!: SwarmConfig;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmControlSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        this._restartRequested = false;
        this._commands.stream(RESTART_ROWS).consume(({command}) => {
            if (command.restartPresses === command.appliedRestartPresses) return Unchanged;
            command.appliedRestartPresses = command.restartPresses;
            this._restartRequested = true;
            return undefined;
        });
        if (isServerHost(this.world)) this.hostGame(state);
        else this.playAlone(state);
    }

    private playAlone(state: SwarmState): void {
        const requests = this.world.resources.getOrCreate(SwarmRunRequests);
        if (requests.returnToTitle) {
            requests.returnToTitle = false;
            requests.restart = false;
            this.returnToTitle(state);
            return;
        }
        if (state.phase === SwarmPhase.Starting) {
            if (this.gameplaySceneReady()) this.startNewGame(state);
            return;
        }
        if (requests.restart) {
            requests.restart = false;
            if (isPlayPhase(state.phase)) {
                this.clearField(state);
                return;
            }
        }
        const startPressed = this.world.resources.get(Input).actionPressed(this._actions.start);
        if (state.phase === SwarmPhase.Title && !this._settingsMenus.hasEntity() && !this._sceneLoading && startPressed && titleChoiceUnlocked(this.world)) {
            this.clearField(state);
            this.loadScene(GAMEPLAY_SCENE_FILE);
            if (presentsEffects(this.world)) playUiConfirmSound(this.world);
            return;
        }
        if (state.phase === SwarmPhase.GameOver && this._restartRequested) this.clearField(state);
    }

    private hostGame(state: SwarmState): void {
        if (!this.gameplaySceneReady()) {
            if (!this._sceneLoading) this.loadScene(GAMEPLAY_SCENE_FILE);
            return;
        }
        if (this._players.entityCountIncludingDisabled() === 0) {
            if (state.phase !== SwarmPhase.Title) this.idle(state);
            return;
        }
        if (state.phase === SwarmPhase.Title) {
            this.clearField(state);
            return;
        }
        if (state.phase === SwarmPhase.Starting) {
            if (this.waitingForShipChoices()) return;
            this.startNewGame(state);
            return;
        }
        if (state.phase === SwarmPhase.GameOver && this._restartRequested) this.clearField(state);
    }

    private waitingForShipChoices(): boolean {
        this._everyShipChose = true;
        this._playerCommands.stream(CHOICE_ROWS).consume(({command}) => {
            if (command.ship === NO_RUN_OPTION_CHOICE) this._everyShipChose = false;
        });
        if (this._everyShipChose) return false;
        this._startingWaitMs += simulationStepMs(this.world);
        return this._startingWaitMs < this.world.resources.get(SwarmConfig).coop.shipChoiceWaitMs;
    }

    private startNewGame(state: SwarmState): void {
        reloadSwarmState(this.world, state);
        const config = this.world.resources.get(SwarmConfig), options = this.world.resources.get(SwarmRunOptions);
        const hosting = isServerHost(this.world);
        state.difficulty = hosting ? this.firstPlayerDifficulty(config, options.difficulty) : options.difficulty;
        const difficulty = difficultyAt(config, state.difficulty);
        this._config = config;
        this._assignsOptionShip = !hosting;
        this._optionShip = options.ship;
        this._shipLivesAdded = 0;
        this._ships.stream(START_ROWS).consume(({ship}) => {
            if (this._assignsOptionShip) ship.model = this._optionShip;
            this._shipLivesAdded += shipModelAt(this._config, ship.model).maxLivesAdded;
            ship.xUnits = ship.spawnXUnits;
            ship.yUnits = ship.spawnYUnits;
            ship.fireCooldownMs = NO_FIRE_COOLDOWN_MS;
            ship.magazineShots = shipLoadoutOf(this.world, ship.model).magazineCapacity;
            ship.invulnerableRemainingMs = this._config.ship.startInvulnerabilityMs;
        });
        state.shipLivesAdded = this._shipLivesAdded;
        state.phase = SwarmPhase.Playing;
        state.wave = config.waves.firstWave;
        state.startWave = config.waves.firstWave;
        state.lives = teamLoadoutOf(this.world).maxLives;
        state.bombs = Math.max(NO_BOMBS, config.bomb.startBombs + difficulty.startBombsAdded);
        state.rerolls = config.augments.rerollsPerRun;
        state.intermissionRemainingMs = config.waves.intermissionMs;
    }

    private firstPlayerDifficulty(config: SwarmConfig, fallback: number): number {
        this._firstConnection = NO_CONNECTION;
        this._firstDifficulty = fallback;
        this._config = config;
        this._playerCommands.stream(DIFFICULTY_ROWS).consume(({command, owner}) => {
            if (owner.connectionId >= this._firstConnection || !isDifficulty(this._config, command.difficulty)) return;
            this._firstConnection = owner.connectionId;
            this._firstDifficulty = command.difficulty;
        });
        return this._firstDifficulty;
    }

    private gameplaySceneReady(): boolean {
        return !this._sceneLoading && this.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE_FILE;
    }

    private loadScene(path: string): void {
        this._sceneLoading = true;
        void loadSceneLoggingFailures(this.world, path).finally(() => {
            this._sceneLoading = false;
        });
    }

    private returnToTitle(state: SwarmState): void {
        this.clearEntities();
        reloadSwarmState(this.world, state);
        this.loadScene(TITLE_SCENE_FILE);
    }

    private clearField(state: SwarmState): void {
        this.clearEntities();
        this._startingWaitMs = NO_WAIT_MS;
        state.phase = SwarmPhase.Starting;
    }

    private idle(state: SwarmState): void {
        this.clearEntities();
        state.phase = SwarmPhase.Title;
    }

    private clearEntities(): void {
        const buffer = commandBufferOf(this.world);
        buffer.destroyQuery(this._enemies);
        buffer.destroyQuery(this._bullets);
        buffer.destroyQuery(this._sparks);
        buffer.destroyQuery(this._shockwaves);
        buffer.destroyQuery(this._effects);
        buffer.destroyQuery(this._enemyShots);
        buffer.destroyQuery(this._popups);
        this.world.resources.tryGet(KillEffects)?.clearPopups();
    }
}
