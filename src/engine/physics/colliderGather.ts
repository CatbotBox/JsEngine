import type {Entity} from "../core/entity";

export interface ColliderGather {
    addSphere(owner: Entity, matrices: Float32Array, offset: number, radiusUnits: number): void;

    addAabb(owner: Entity, matrices: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void;

    addBox(owner: Entity, matrices: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void;
}
