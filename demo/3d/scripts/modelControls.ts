import {System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {InputAction, ResolvedInputActions} from "@jsengine/engine/input";
import {Quaternions, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec3, Vec3} from "@jsengine/engine/math";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import {ModelGrid} from "./components";
import {assetModelFiles, ModelCatalog} from "./modelCatalog";
import type {CatalogModel} from "./modelCatalog";
import {PlacedModels} from "./placedModels";
import {Demo3dSession, sessionOf} from "./session";
import {Demo3dConfig} from "./config";
import {commandBufferOf, INCLUDING_DISABLED, requirePrefabSpawner} from "./worldAccess";

const MODEL_CONTROLS_PRIORITY = -10;
const NO_TURN_RAD = 0;
const FIRST_MODEL = 0;
const NEXT_INDEX_STEP = 1;

const ModelControlsAction = {
    RotateModelsUp: "rotateModelsUp",
    RotateModelsDown: "rotateModelsDown",
    RotateModelsLeft: "rotateModelsLeft",
    RotateModelsRight: "rotateModelsRight",
    ShrinkModels: "shrinkModels",
    GrowModels: "growModels",
    SpawnModel: "spawnModel",
    DespawnModel: "despawnModel",
    NextModel: "nextModel",
    ReloadModels: "reloadModels",
} as const;

interface ActionHandler {
    readonly action: InputAction;
    readonly run: () => void;
}

type ScaleCombiner = (out: Vec3, scale: ReadonlyVec3, factor: ReadonlyVec3) => Vec3;

function createSession(world: World): Demo3dSession {
    const spawner = requirePrefabSpawner(world);
    const session = new Demo3dSession(new ModelCatalog(spawner, assetModelFiles(world, spawner)), new PlacedModels(world));
    session.catalog.refresh(world.resources.get(Demo3dConfig).models);
    return session;
}

export class Demo3dModelControlsSystem extends System {
    private _grids = this.createEntityQuery([ModelGrid]);
    private _actions!: ResolvedInputActions<typeof ModelControlsAction>;
    private _keyDownHandlers: readonly ActionHandler[] = [];
    private _keyPressHandlers: readonly ActionHandler[] = [];
    private _scaleFactor: Vec3 = Vec.alloc3();
    private _scaleStep = Number.NaN;

    override priority(): number {
        return MODEL_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        const session = this.world.resources.insert(createSession(this.world));
        this.downloadModelsLoadedUpFront(session);
        const actions = resolveInputActions(this.world, ModelControlsAction);
        this._actions = actions;
        this._keyDownHandlers = [
            {action: actions.RotateModelsUp, run: () => this.rotateModels(this.config().modelControls.rotateStepRad, NO_TURN_RAD)},
            {action: actions.RotateModelsDown, run: () => this.rotateModels(-this.config().modelControls.rotateStepRad, NO_TURN_RAD)},
            {action: actions.RotateModelsLeft, run: () => this.rotateModels(NO_TURN_RAD, -this.config().modelControls.rotateStepRad)},
            {action: actions.RotateModelsRight, run: () => this.rotateModels(NO_TURN_RAD, this.config().modelControls.rotateStepRad)},
            {action: actions.ShrinkModels, run: () => this.scaleModels(Vec.divInto)},
            {action: actions.GrowModels, run: () => this.scaleModels(Vec.mulInto)},
        ];
        this._keyPressHandlers = [
            {action: actions.SpawnModel, run: () => this.spawnSelected()},
            {action: actions.DespawnModel, run: () => this.despawnLast()},
            {action: actions.NextModel, run: () => this.selectNextModel()},
            {action: actions.ReloadModels, run: () => this.reloadModels()},
        ];
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const session = sessionOf(this.world);
        session.placedModels.sync();
        this.primeSelection(session);
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            for (const handler of this._keyDownHandlers) if (input.isActionEvent(event, handler.action)) handler.run();
            if (event.repeat) continue;
            for (const handler of this._keyPressHandlers) if (input.isActionEvent(event, handler.action)) handler.run();
        }
    }

    private config(): Demo3dConfig {
        return this.world.resources.get(Demo3dConfig);
    }

    private grid(): ModelGrid | undefined {
        return this._grids.tryGetSingleton({grid: ModelGrid}, INCLUDING_DISABLED)?.grid;
    }

    private rotateModels(pitchRad: number, yawRad: number): void {
        const grid = this.grid();
        if (grid === undefined) return;
        if (pitchRad !== NO_TURN_RAD) Vec.setX(grid.rotationRad, Vec.x(grid.rotationRad) + pitchRad);
        if (yawRad !== NO_TURN_RAD) Vec.setY(grid.rotationRad, Vec.y(grid.rotationRad) + yawRad);
        sessionOf(this.world).placedModels.rotateAll(Quaternions.eulerToQuat(grid.rotationRad));
    }

    private scaleModels(applyFactor: ScaleCombiner): void {
        const grid = this.grid();
        if (grid === undefined) return;
        applyFactor(grid.scale, grid.scale, this.scaleFactor(this.config().modelControls.scaleStep));
        sessionOf(this.world).placedModels.scaleAll(grid.scale);
    }

    private scaleFactor(step: number): ReadonlyVec3 {
        if (step !== this._scaleStep) {
            this._scaleStep = step;
            this._scaleFactor = Vec.alloc3(step, step, step);
        }
        return this._scaleFactor;
    }

    private primeSelection(session: Demo3dSession): void {
        if (session.selectionPrimed) return;
        const grid = this.grid();
        if (grid === undefined) return;
        session.selectionPrimed = true;
        this.clampSelection(grid, session);
        this.downloadSelected(grid, session);
    }

    private clampSelection(grid: ModelGrid, session: Demo3dSession): void {
        if (grid.selectedModelIndex >= session.catalog.models.length) grid.selectedModelIndex = FIRST_MODEL;
    }

    private downloadModelsLoadedUpFront(session: Demo3dSession): void {
        session.catalog.downloadModelsLoadedUpFront((loaded, queuedSpawns) => this.spawnQueued(loaded, queuedSpawns));
    }

    private downloadSelected(grid: ModelGrid, session: Demo3dSession): void {
        const model = session.catalog.models[grid.selectedModelIndex];
        if (model !== undefined) session.catalog.downloadUnlessLoaded(model, (loaded, queuedSpawns) => this.spawnQueued(loaded, queuedSpawns));
    }

    private spawnSelected(): void {
        const grid = this.grid();
        if (grid === undefined) return;
        const session = sessionOf(this.world);
        const model = session.catalog.models[grid.selectedModelIndex];
        if (model === undefined) return;
        if (model.template !== undefined) {
            session.placedModels.spawn(model.template, commandBufferOf(this.world), grid);
            return;
        }
        const pending = session.catalog.downloadUnlessLoaded(model, (loaded, queuedSpawns) => this.spawnQueued(loaded, queuedSpawns));
        if (pending !== undefined) pending.queuedSpawns++;
    }

    private spawnQueued(model: CatalogModel, count: number): void {
        const grid = this.grid();
        const template = model.template;
        if (grid === undefined || template === undefined) return;
        const session = sessionOf(this.world);
        session.placedModels.sync();
        for (let i = 0; i < count; i++) session.placedModels.spawn(template, commandBufferOf(this.world), grid);
    }

    private despawnLast(): void {
        const grid = this.grid();
        if (grid !== undefined) sessionOf(this.world).placedModels.despawnLast(commandBufferOf(this.world), grid);
    }

    private selectNextModel(): void {
        const grid = this.grid();
        const session = sessionOf(this.world);
        const count = session.catalog.models.length;
        if (grid === undefined || count === 0) return;
        grid.selectedModelIndex = (grid.selectedModelIndex + NEXT_INDEX_STEP) % count;
        this.downloadSelected(grid, session);
    }

    private reloadModels(): void {
        const config = this.config();
        const session = sessionOf(this.world);
        const path = dataAssetPathOf(config);
        try {
            if (path !== undefined) this.world.resources.get(DataAssets).reload(path);
        } catch (error) {
            console.error(`Could not reload ${path}:`, error);
        }
        session.catalog.refresh(config.models);
        this.downloadModelsLoadedUpFront(session);
        const grid = this.grid();
        if (grid === undefined) return;
        this.clampSelection(grid, session);
        this.downloadSelected(grid, session);
    }
}
