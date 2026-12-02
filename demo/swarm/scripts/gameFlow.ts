import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor, World} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Ghost, PredictedSimulationGroup} from "@jsengine/engine/network";
import {DataAssets, dataAssetPathOf, SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {BombShockwave, Bullet, Enemy, EnemyShot, ScorePopup, Ship, ShipCommand, Spark, SwarmEffect, SwarmHud, SwarmSettingsMenu} from "./components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../generated/config";
import {isServerHost} from "./session";
import {shipLoadoutOf} from "./augments";
import {KillEffects} from "./feel";
import {PlayerShipSystem} from "./players";
import {ShipCommandSystem} from "./ship";
import {SwarmUiDisplaySystem} from "./uiDisplay";

const STATE_FILE = "assets/state.asset.json";
const GAMEPLAY_SCENE_FILE = "scenes/main.scene.json";
const NO_FIRE_COOLDOWN_MS = 0;
const RESTART_ROWS = {write: {command: ShipCommand}};
const RESET_ROWS = {write: {ship: Ship}};

function startNewGame(world: World, state: SwarmState): void {
    const path = dataAssetPathOf(state);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`SwarmState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
    const config = world.resources.get(SwarmConfig);
    state.phase = SwarmPhase.Playing;
    state.wave = config.waves.firstWave;
    state.lives = shipLoadoutOf(world).maxLives;
    state.bombs = config.bomb.startBombs;
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

export class SwarmControlSystem extends System {
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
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
        const settingsClosing = this._settingsMenus.hasEntity() && input.actionPressed(this._actions.closeSettings);
        if (!settingsClosing && input.actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.toggleHud)) this.toggleHud();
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
    private _actions!: ProjectInputActions;
    private _gameplaySceneLoading = false;
    private _restartRequested = false;
    private _startInvulnerabilityMs = 0;
    private _magazineCapacity = 0;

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
        if (state.phase === SwarmPhase.Starting) {
            if (this.gameplaySceneReady()) this.startNewGame(state);
            return;
        }
        if (state.phase === SwarmPhase.Title && !this._settingsMenus.hasEntity() && this.world.resources.get(Input).actionPressed(this._actions.start)) {
            this.clearField(state);
            this.loadGameplayScene();
            return;
        }
        if (state.phase === SwarmPhase.GameOver && this._restartRequested) this.clearField(state);
    }

    private hostGame(state: SwarmState): void {
        if (!this.gameplaySceneReady()) {
            if (!this._gameplaySceneLoading) this.loadGameplayScene();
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
            this.startNewGame(state);
            return;
        }
        if (state.phase === SwarmPhase.GameOver && this._restartRequested) this.clearField(state);
    }

    private startNewGame(state: SwarmState): void {
        startNewGame(this.world, state);
        this._startInvulnerabilityMs = this.world.resources.get(SwarmConfig).ship.startInvulnerabilityMs;
        this._magazineCapacity = shipLoadoutOf(this.world).magazineCapacity;
        this._ships.stream(RESET_ROWS).consume(({ship}) => {
            ship.xUnits = ship.spawnXUnits;
            ship.yUnits = ship.spawnYUnits;
            ship.fireCooldownMs = NO_FIRE_COOLDOWN_MS;
            ship.magazineShots = this._magazineCapacity;
            ship.invulnerableRemainingMs = this._startInvulnerabilityMs;
        });
    }

    private gameplaySceneReady(): boolean {
        return !this._gameplaySceneLoading && this.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE_FILE;
    }

    private loadGameplayScene(): void {
        this._gameplaySceneLoading = true;
        void this.world.resources.get(SceneLoader).load(GAMEPLAY_SCENE_FILE)
            .catch(error => {
                if (!(error instanceof SceneLoadCancelledError)) console.error(`Swarm could not load the gameplay scene ${GAMEPLAY_SCENE_FILE}`, error);
            })
            .finally(() => {
                this._gameplaySceneLoading = false;
            });
    }

    private clearField(state: SwarmState): void {
        this.clearEntities();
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
