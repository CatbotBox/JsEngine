import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {MAT4_FLOATS_SHIFT} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BroadphaseSystem} from "./broadphaseSystem";
import {CAPSULE_HALF_HEIGHT, CAPSULE_RADIUS, CapsuleCollider} from "./capsuleCollider";
import {CAPSULE_SHAPE_EXTENSION} from "./capsuleShapeExtension";
import type {ColliderGather} from "./colliderGather";
import {ColliderOwners} from "./colliderOwners";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";
import {installShapeExtension} from "./shapeExtensions";
import {dropCapsuleZ, setCapsuleFromMatrix, SHAPE_CAPSULE} from "./shapes/capsule";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import type {SystemCtor} from "../core/system";

type GatherSpan = ColumnSpan<"collider" | "localToWorld">;

export class CapsuleColliderGatherSystem extends System {
    private readonly capsules = this.createEntityQuery([CapsuleCollider, LocalToWorld]);
    private gather: ColliderGather | undefined;
    private owners: ColliderOwners | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BodyMembershipSystem, ColliderGatherSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BroadphaseSystem];
    }

    protected onCreate(): void {
        installShapeExtension(SHAPE_CAPSULE, CAPSULE_SHAPE_EXTENSION);
        this.requireAnyForUpdate(this.capsules);
        this.world.getOrCreateSystem(PhysicsSystemGroup).addColliderType(CapsuleCollider);
        this.world.getOrCreateSystem(BodyMembershipSystem).addColliderType(CapsuleCollider);
        this.world.ensureSystemExists(BroadphaseSystem);
    }

    onUpdate(): void {
        this.gather = this.world.resources.getOrCreate(PhysicsWorld).latestSnapshot;
        this.owners = this.world.resources.getOrCreate(ColliderOwners);
        this.capsules.stream({read: {collider: CapsuleCollider, localToWorld: LocalToWorld}}).consumeSpans(this.gatherCapsules);
    }

    private readonly gatherCapsules = (span: GatherSpan): void => {
        const gather = this.gather!, owners = this.owners!, parts = gather.parts, ignoreZ = gather.ignoreZ, entities = span.entities;
        const values = span.cols.collider!, matrices = span.cols.localToWorld!, stride = CapsuleCollider.f32Width;
        for (let i = span.start; i < span.end; i++) {
            const v = i * stride, part = gather.addPart(owners.ownerOf(entities[i]));
            setCapsuleFromMatrix(parts, part, matrices, i << MAT4_FLOATS_SHIFT, values[v + CAPSULE_RADIUS], values[v + CAPSULE_HALF_HEIGHT]);
            if (ignoreZ) dropCapsuleZ(parts, part);
            gather.includePart(part);
        }
    };
}
