import {BeforeTranslationSystemGroup, EntityCommandBufferSystem, System} from "@jsengine/engine/core";
import type {ColumnSpan, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Quaternions, Random, Vec} from "@jsengine/engine/math";
import type {PrefabAsset, PrefabSpawner} from "@jsengine/engine/scene";
import {Input} from "@jsengine/engine/input";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {DroppedBox} from "./components";
import {Demo3dConfig} from "./config";
import type {DroppedBoxConfig} from "./config";
import {DEMO_3D_CONFIG_FILE} from "./modelCatalog";
import {commandBufferOf, requirePrefabSpawner} from "./worldAccess";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const FULL_TURN_RAD = 2 * Math.PI;
const NO_TURN_RAD = 0;
const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_Y = 1;
const DROP_BOX_PRIORITY = -10;

type FallenSpan = ColumnSpan<"position">;

function randomOf(world: World): Random {
    const random = world.resources.getOrCreate(Random);
    random.reseedIfChanged(world.resources.get(Demo3dConfig).randomSeed);
    return random;
}

function requireDroppedBoxPrefab(config: DroppedBoxConfig): PrefabAsset {
    if (config.prefab === undefined) throw new Error(`Demo3dConfig.droppedBoxes.prefab names no prefab: set it in ${DEMO_3D_CONFIG_FILE}`);
    return config.prefab;
}

export function dropBox(world: World, buffer: EntityCommandBuffer, spawner: PrefabSpawner): void {
    const config = world.resources.get(Demo3dConfig).droppedBoxes, random = randomOf(world);
    const spawned = spawner.spawn(buffer, requireDroppedBoxPrefab(config));
    const position = spawned.rootComponent(LocalPosition), spawnAt = config.spawnPositionUnits, jitter = config.spawnJitterUnits;
    position.x = Vec.x(spawnAt) + random.between(-jitter, jitter);
    position.y = Vec.y(spawnAt);
    position.z = Vec.z(spawnAt) + random.between(-jitter, jitter);
    const turn = Vec.alloc3(random.between(NO_TURN_RAD, FULL_TURN_RAD), random.between(NO_TURN_RAD, FULL_TURN_RAD), random.between(NO_TURN_RAD, FULL_TURN_RAD));
    spawned.rootComponent(LocalRotation).xyzw = Quaternions.eulerToQuat(turn);
}

export class Demo3dDropBoxSystem extends System {
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return DROP_BOX_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.dropBox)) dropBox(this.world, commandBufferOf(this.world), requirePrefabSpawner(this.world));
    }
}

export class Demo3dDroppedBoxDespawnSystem extends System {
    private readonly boxes = this.createEntityQuery([DroppedBox, LocalPosition]);
    private buffer: EntityCommandBuffer | undefined;
    private despawnBelowUnits = 0;

    protected onCreate(): void {
        this.requireAnyForUpdate(this.boxes);
        this.requireResourceForUpdate(Demo3dConfig);
    }

    onUpdate(): void {
        this.despawnBelowUnits = this.world.resources.get(Demo3dConfig).droppedBoxes.despawnBelowUnits;
        this.buffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.boxes.stream({read: {position: LocalPosition}}).consumeSpans(this.despawnFallen);
    }

    private readonly despawnFallen = (span: FallenSpan): void => {
        const buffer = this.buffer!, positions = span.cols.position!, entities = span.entities, below = this.despawnBelowUnits;
        for (let i = span.start; i < span.end; i++) {
            if (positions[i * POSITION_STRIDE + POSITION_Y] < below) buffer.destroyEntity(entities[i]);
        }
    };
}
