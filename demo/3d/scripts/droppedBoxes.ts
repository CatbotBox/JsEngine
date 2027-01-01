import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {ColumnSpan, EntityCommandBuffer, SystemCtor, World} from "@jsengine/engine/core";
import {FULL_TURN_RAD, Quaternions, seededRandomOf, Vec} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Input} from "@jsengine/engine/input";
import {LocalPosition, LocalRotation, TranslationSystemGroup} from "@jsengine/engine/translation";
import {PhysicsSystemGroup} from "@jsengine/engine/physics";
import {DroppedBox} from "./components";
import {Demo3dConfig} from "../generated/resources";
import {DEMO_3D_CONFIG_FILE} from "./modelCatalog";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const NO_TURN_RAD = 0;
const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_Y = 1;
const DROPPED_BOX_PREFAB_FIELD = "Demo3dConfig.droppedBoxes.prefab";

type FallenSpan = ColumnSpan<"position">;

export function dropBox(world: World, buffer: EntityCommandBuffer, spawner: PrefabSpawner): void {
    const demoConfig = world.resources.get(Demo3dConfig), config = demoConfig.droppedBoxes, random = seededRandomOf(world, demoConfig.randomSeed);
    const spawned = spawner.spawn(buffer, requirePrefab(config.prefab, DROPPED_BOX_PREFAB_FIELD, DEMO_3D_CONFIG_FILE));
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

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.get(Input).actionPressed(this._actions.dropBox)) dropBox(this.world, commandBufferOf(this.world), this.world.resources.get(PrefabSpawner));
    }
}

export class Demo3dDroppedBoxDespawnSystem extends System {
    private readonly boxes = this.createEntityQuery([DroppedBox, LocalPosition]);
    private buffer: EntityCommandBuffer | undefined;
    private despawnBelowUnits = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PhysicsSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.boxes);
        this.requireResourceForUpdate(Demo3dConfig);
    }

    onUpdate(): void {
        this.despawnBelowUnits = this.world.resources.get(Demo3dConfig).droppedBoxes.despawnBelowUnits;
        this.buffer = commandBufferOf(this.world);
        this.boxes.stream({read: {position: LocalPosition}}).consumeSpans(this.despawnFallen);
    }

    private readonly despawnFallen = (span: FallenSpan): void => {
        const buffer = this.buffer!, positions = span.cols.position!, entities = span.entities, below = this.despawnBelowUnits;
        for (let i = span.start; i < span.end; i++) {
            if (positions[i * POSITION_STRIDE + POSITION_Y] < below) buffer.destroyEntity(entities[i]);
        }
    };
}
