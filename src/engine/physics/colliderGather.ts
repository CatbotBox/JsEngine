import type {Entity} from "../core/entity";
import type {ShapeRecords} from "./shapeRecords";

export interface ColliderGather {
    readonly ignoreZ: boolean;
    readonly parts: ShapeRecords;

    addSphere(owner: Entity, matrices: Float32Array, offset: number, radiusUnits: number): void;

    addAabb(owner: Entity, matrices: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void;

    addBox(owner: Entity, matrices: Float32Array, offset: number, halfX: number, halfY: number, halfZ: number): void;

    addPart(owner: Entity): number;

    includePart(part: number): void;
}
