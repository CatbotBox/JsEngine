import type {Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {asFloat32Array} from "../../engine/math/types/vec";
import type {ReadonlyVec16} from "../../engine/math/types/vec";
import {AABBCollider} from "../../engine/physics/aabbCollider";
import {BoxCollider} from "../../engine/physics/boxCollider";
import {CapsuleCollider} from "../../engine/physics/capsuleCollider";
import {ShapeRecords} from "../../engine/physics/shapeRecords";
import {AXIS_X, AXIS_Y, AXIS_Z, BOX_AXIS_0, BOX_AXIS_1, BOX_AXIS_2, BOX_CENTRE_X, BOX_CENTRE_Y, BOX_CENTRE_Z, BOX_HALF_0, BOX_HALF_1, BOX_HALF_2} from "../../engine/physics/shapes/box";
import {CAPSULE_AXIS, CAPSULE_HALF, setCapsuleFromMatrix} from "../../engine/physics/shapes/capsule";
import {SphereCollider} from "../../engine/physics/sphereCollider";
import {Trigger} from "../../engine/physics/trigger";
import {childEntitiesOf, untrackedComponentOf} from "../../engine/scene";
import type {EditorColliderShape, EditorVec3} from "../editorProtocol";
import {isSceneEntityHandle} from "./entityInspection";

export type MatrixSource = (world: World, entity: Entity) => ReadonlyVec16;

export const MAX_COLLIDER_GIZMOS = 1024;

const RECORD = 0;
const RECORD_COUNT = 1;
const MATRIX_START = 0;

export class EditorColliders {
    private readonly records = new ShapeRecords(RECORD_COUNT);

    public constructor(private readonly world: World) {
    }

    public shapesOf(entities: readonly Entity[], matrixOf: MatrixSource): EditorColliderShape[] {
        const shapes: EditorColliderShape[] = [];
        const visited = new Set<Entity>();
        const pending: Entity[] = [];
        for (const selected of entities) {
            pending.push(selected);
            while (pending.length > 0 && shapes.length < MAX_COLLIDER_GIZMOS) {
                const entity = pending.pop()!;
                if (visited.has(entity) || !isSceneEntityHandle(this.world, entity)) continue;
                visited.add(entity);
                if (this.world.entityManager.isEnabled(entity)) this.addShapesOf(entity, matrixOf, shapes);
                const children = childEntitiesOf(this.world, entity);
                for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]);
            }
            if (shapes.length >= MAX_COLLIDER_GIZMOS) break;
            pending.length = 0;
        }
        return shapes;
    }

    private addShapesOf(entity: Entity, matrixOf: MatrixSource, shapes: EditorColliderShape[]): void {
        const world = this.world;
        const sphere = untrackedComponentOf<SphereCollider>(world, entity, ComponentType.of(SphereCollider));
        const aabb = untrackedComponentOf<AABBCollider>(world, entity, ComponentType.of(AABBCollider));
        const box = untrackedComponentOf<BoxCollider>(world, entity, ComponentType.of(BoxCollider));
        const capsule = untrackedComponentOf<CapsuleCollider>(world, entity, ComponentType.of(CapsuleCollider));
        if (sphere === undefined && aabb === undefined && box === undefined && capsule === undefined) return;
        const matrix = asFloat32Array(matrixOf(world, entity));
        const trigger = untrackedComponentOf<Trigger>(world, entity, ComponentType.of(Trigger)) !== undefined;
        const records = this.records;
        if (sphere !== undefined && shapes.length < MAX_COLLIDER_GIZMOS) {
            records.setSphereFromMatrix(RECORD, matrix, MATRIX_START, sphere.radiusUnits);
            shapes.push({kind: "sphere", entity, trigger, center: this.recordCenter(), radius: records.radius[RECORD]});
        }
        if (aabb !== undefined && shapes.length < MAX_COLLIDER_GIZMOS) {
            records.setAabbFromMatrix(RECORD, matrix, MATRIX_START, aabb.halfExtentX, aabb.halfExtentY, aabb.halfExtentZ);
            shapes.push(this.recordBox(entity, trigger));
        }
        if (box !== undefined && shapes.length < MAX_COLLIDER_GIZMOS) {
            records.setBoxFromMatrix(RECORD, matrix, MATRIX_START, box.halfExtentX, box.halfExtentY, box.halfExtentZ);
            shapes.push(this.recordBox(entity, trigger));
        }
        if (capsule !== undefined && shapes.length < MAX_COLLIDER_GIZMOS) {
            setCapsuleFromMatrix(records, RECORD, matrix, MATRIX_START, capsule.radiusUnits, capsule.halfHeightUnits);
            shapes.push({
                kind: "capsule", entity, trigger, center: this.recordCenter(), axis: this.recordAxis(CAPSULE_AXIS),
                halfHeight: records.boxes[CAPSULE_HALF], radius: records.radius[RECORD],
            });
        }
    }

    private recordBox(entity: Entity, trigger: boolean): EditorColliderShape {
        const boxes = this.records.boxes;
        return {
            kind: "box", entity, trigger, center: this.recordCenter(),
            axes: [this.recordAxis(BOX_AXIS_0), this.recordAxis(BOX_AXIS_1), this.recordAxis(BOX_AXIS_2)],
            halfExtents: [boxes[BOX_HALF_0], boxes[BOX_HALF_1], boxes[BOX_HALF_2]],
        };
    }

    private recordCenter(): EditorVec3 {
        const boxes = this.records.boxes;
        return [boxes[BOX_CENTRE_X], boxes[BOX_CENTRE_Y], boxes[BOX_CENTRE_Z]];
    }

    private recordAxis(axisOffset: number): EditorVec3 {
        const boxes = this.records.boxes;
        return [boxes[axisOffset + AXIS_X], boxes[axisOffset + AXIS_Y], boxes[axisOffset + AXIS_Z]];
    }
}
