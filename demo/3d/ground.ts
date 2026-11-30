import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AABBCollider} from "@jsengine/engine/physics";
import {LocalPosition} from "@jsengine/engine/translation";
import {Demo3dConfig} from "./config";

export const GROUND_COLLIDER_ENTITY_NAME = "groundCollider";
export const GROUND_COLLIDER_HALF_THICKNESS_UNITS = 0.5;
const CENTRED = 0;

export class Demo3dGroundColliderSystem extends System {
    private groundCollider: Entity = NULL_ENTITY;

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
    }

    onUpdate(): void {
        if (this.groundCollider !== NULL_ENTITY && this.entityManager.exists(this.groundCollider)) return;
        const ground = this.world.resources.get(Demo3dConfig).groundPlane, half = ground.halfSizeUnits;
        this.groundCollider = this.entityManager.createEntity(GROUND_COLLIDER_ENTITY_NAME, [
            new LocalPosition(CENTRED, ground.heightUnits - GROUND_COLLIDER_HALF_THICKNESS_UNITS, CENTRED),
            new AABBCollider(half, GROUND_COLLIDER_HALF_THICKNESS_UNITS, half),
        ]);
    }
}
