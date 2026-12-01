import {getEntityCreationOrder, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {InputAction, ResolvedInputActions} from "@jsengine/engine/input";
import {Quaternions, Vec} from "@jsengine/engine/math";
import type {ReadonlyVec3, Vec3} from "@jsengine/engine/math";
import {DataAssets, dataAssetPathOf} from "@jsengine/engine/scene";
import type {PrefabTemplate} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation, LocalScale} from "@jsengine/engine/translation";
import {ModelGrid, ModelGridSlot} from "./components";
import {assetModelFiles, ModelCatalog} from "./modelCatalog";
import type {CatalogModel} from "./modelCatalog";
import {Demo3dSession, sessionOf} from "./session";
import {Demo3dConfig} from "./config";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, requirePrefabSpawner} from "./worldAccess";

const MODEL_CONTROLS_PRIORITY = -10;
const NO_TURN_RAD = 0;
const FIRST_MODEL = 0;
const NEXT_INDEX_STEP = 1;
const FIRST_SLOT = 0;
const NEXT_SLOT_STEP = 1;
const HALF = 0.5;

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

type PlacementRequest =
    | {readonly kind: "spawn"; readonly template: PrefabTemplate}
    | {readonly kind: "despawnLast"};

const DESPAWN_LAST_REQUEST: PlacementRequest = {kind: "despawnLast"};

interface PlacedModel {
    readonly entity: Entity;
    readonly slot: number;
    readonly spawnedPosition: LocalPosition | undefined;
}

interface GridShape {
    readonly columns: number;
    readonly rows: number;
    readonly layers: number;
    readonly spacing: number;
}

function bySlotThenCreationOrder(a: PlacedModel, b: PlacedModel): number {
    return a.slot - b.slot || getEntityCreationOrder(a.entity)! - getEntityCreationOrder(b.entity)!;
}

function nextSlot(models: readonly PlacedModel[]): number {
    let slot = FIRST_SLOT;
    for (const model of models) slot = Math.max(slot, model.slot + NEXT_SLOT_STEP);
    return slot;
}

function gridShapeFor(count: number, spacing: number): GridShape {
    const columns = Math.ceil(Math.cbrt(count));
    const rows = Math.ceil(Math.sqrt(count / columns));
    const layers = Math.ceil(count / (columns * rows));
    return {columns, rows, layers, spacing};
}

function centeredCell(index: number, cells: number, spacing: number): number {
    return (index - (cells - 1) * HALF) * spacing;
}

function placeInCell(position: LocalPosition, rank: number, shape: GridShape): void {
    const {columns, rows, layers, spacing} = shape;
    position.x = centeredCell(rank % columns, columns, spacing);
    position.y = centeredCell(Math.floor(rank / columns) % rows, rows, spacing);
    position.z = centeredCell(Math.floor(rank / (columns * rows)), layers, spacing);
}

function createSession(world: World): Demo3dSession {
    const spawner = requirePrefabSpawner(world);
    const session = new Demo3dSession(new ModelCatalog(spawner, assetModelFiles(world, spawner)));
    session.catalog.refresh(world.resources.get(Demo3dConfig).models);
    return session;
}

export class Demo3dModelControlsSystem extends System {
    private _grids = this.createEntityQuery([ModelGrid]);
    private _placed = this.createEntityQuery([ModelGridSlot, LocalPosition, LocalRotation, LocalScale]);
    private _placementRequests: PlacementRequest[] = [];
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
        this.primeSelection(sessionOf(this.world));
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            for (const handler of this._keyDownHandlers) if (input.isActionEvent(event, handler.action)) handler.run();
            if (event.repeat) continue;
            for (const handler of this._keyPressHandlers) if (input.isActionEvent(event, handler.action)) handler.run();
        }
        this.applyPlacementRequests();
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
        const rotation = Quaternions.eulerToQuat(grid.rotationRad);
        this._placed.stream({write: {model: LocalRotation}}, INCLUDING_DISABLED).consume(({model}) => {
            model.xyzw = rotation;
        });
    }

    private scaleModels(applyFactor: ScaleCombiner): void {
        const grid = this.grid();
        if (grid === undefined) return;
        applyFactor(grid.scale, grid.scale, this.scaleFactor(this.config().modelControls.scaleStep));
        const scale = grid.scale;
        this._placed.stream({write: {model: LocalScale}}, INCLUDING_DISABLED).consume(({model}) => {
            model.xyz = scale;
        });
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
            this._placementRequests.push({kind: "spawn", template: model.template});
            return;
        }
        const pending = session.catalog.downloadUnlessLoaded(model, (loaded, queuedSpawns) => this.spawnQueued(loaded, queuedSpawns));
        if (pending !== undefined) pending.queuedSpawns++;
    }

    private spawnQueued(model: CatalogModel, count: number): void {
        const template = model.template;
        if (template === undefined) return;
        for (let i = 0; i < count; i++) this._placementRequests.push({kind: "spawn", template});
    }

    private despawnLast(): void {
        this._placementRequests.push(DESPAWN_LAST_REQUEST);
    }

    private applyPlacementRequests(): void {
        if (this._placementRequests.length === 0) return;
        const requests = this._placementRequests;
        this._placementRequests = [];
        const grid = this.grid();
        if (grid === undefined) return;
        const buffer = commandBufferOf(this.world);
        const models = this.placedModelsInGridOrder();
        for (const request of requests) {
            if (request.kind === "spawn") {
                models.push(this.spawnModel(request.template, buffer, grid, nextSlot(models)));
                continue;
            }
            const last = models.pop();
            if (last !== undefined) buffer.destroyEntity(last.entity);
        }
        this.layOut(models, grid.spacingUnits);
    }

    private placedModelsInGridOrder(): PlacedModel[] {
        const models: PlacedModel[] = [];
        this._placed.stream({read: {model: ModelGridSlot}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, model}) => {
            models.push({entity, slot: model.slot, spawnedPosition: undefined});
        });
        return models.sort(bySlotThenCreationOrder);
    }

    private spawnModel(template: PrefabTemplate, buffer: EntityCommandBuffer, grid: ModelGrid, slot: number): PlacedModel {
        const spawned = template.spawn(buffer);
        spawned.rootComponent(ModelGridSlot).slot = slot;
        spawned.rootComponent(LocalRotation).xyzw = Quaternions.eulerToQuat(grid.rotationRad);
        spawned.rootComponent(LocalScale).xyz = grid.scale;
        return {entity: spawned.root, slot, spawnedPosition: spawned.rootComponent(LocalPosition)};
    }

    private layOut(models: readonly PlacedModel[], spacing: number): void {
        if (models.length === 0) return;
        const shape = gridShapeFor(models.length, spacing);
        const ranks = new Map<Entity, number>();
        models.forEach((model, rank) => {
            if (model.spawnedPosition === undefined) ranks.set(model.entity, rank);
            else placeInCell(model.spawnedPosition, rank, shape);
        });
        this._placed.stream({write: {position: LocalPosition}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, position}) => {
            const rank = ranks.get(entity);
            if (rank === undefined) return Unchanged;
            placeInCell(position, rank, shape);
        });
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
