import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {DataAssets, dataAssetPathOf, SceneLoadCancelledError, SceneLoader} from "@jsengine/engine/scene";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {BombShockwave, Bullet, Enemy, Spark, SwarmHud, SwarmSettingsMenu} from "./components";
import {CONTROL_PRIORITY} from "./frameOrder";
import {SwarmPhase, SwarmState} from "./resources";
import {commandBufferOf} from "./simulation";
import {SwarmConfig} from "./config";

const STATE_FILE = "assets/state.asset.json";
const GAMEPLAY_SCENE_FILE = "scenes/main.scene.json";

function startNewGame(world: World, state: SwarmState): void {
    const path = dataAssetPathOf(state);
    if (path === undefined || world.resources.get(DataAssets).reload(path) === undefined) {
        throw new Error(`SwarmState has no starting values to reload: load it from ${STATE_FILE} through "resources" in jsengine.project.json`);
    }
    const config = world.resources.get(SwarmConfig);
    state.phase = SwarmPhase.Playing;
    state.wave = config.waves.firstWave;
    state.lives = config.ship.startLives;
    state.bombs = config.bomb.startBombs;
    state.invulnerableRemainingMs = config.ship.startInvulnerabilityMs;
    state.intermissionRemainingMs = config.waves.intermissionMs;
}

export class SwarmGameFlowSystem extends System {
    private _enemies = this.createEntityQuery([Enemy]);
    private _bullets = this.createEntityQuery([Bullet]);
    private _sparks = this.createEntityQuery([Spark]);
    private _shockwaves = this.createEntityQuery([BombShockwave]);
    private _settingsMenus = this.createEntityQuery([SwarmSettingsMenu]);
    private _huds = this.createEntityQuery([SwarmHud]);
    private _actions!: ProjectInputActions;
    private _gameplaySceneLoading = false;

    override priority(): number {
        return CONTROL_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const state = this.world.resources.get(SwarmState);
        const settingsOpen = this._settingsMenus.hasEntity();
        const settingsClosing = settingsOpen && input.actionPressed(this._actions.closeSettings);
        if (!settingsClosing && input.actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        if (input.actionPressed(this._actions.toggleHud)) this.toggleHud();
        // Starting lasts until the gameplay scene is active and at least one frame: the ECB destroyed the old entities at the end of the frame that queued it, so reset only then.
        if (state.phase === SwarmPhase.Starting) {
            if (this.gameplaySceneReady()) startNewGame(this.world, state);
            return;
        }
        if (state.phase === SwarmPhase.Title && !settingsOpen && input.actionPressed(this._actions.start)) {
            this.clearField(state);
            this.loadGameplayScene();
            return;
        }
        if (state.phase === SwarmPhase.GameOver && input.actionPressed(this._actions.restart)) this.clearField(state);
    }

    private toggleHud(): void {
        const hud = this._huds.tryGetSingleton({hud: SwarmHud})?.hud.hud ?? NULL_ENTITY;
        if (hud !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(hud, !this.world.entityManager.isEnabled(hud));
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
        const buffer = commandBufferOf(this.world);
        buffer.destroyQuery(this._enemies);
        buffer.destroyQuery(this._bullets);
        buffer.destroyQuery(this._sparks);
        buffer.destroyQuery(this._shockwaves);
        state.phase = SwarmPhase.Starting;
    }
}
