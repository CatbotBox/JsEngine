import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {MAT4_FLOATS_SHIFT} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import {AABBCollider} from "./aabbCollider";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BoxCollider} from "./boxCollider";
import type {ColliderGather} from "./colliderGather";
import {ColliderOwners} from "./colliderOwners";
import {COLLIDER_GATHER_PRIORITY} from "./physicsPriorities";
import {PhysicsSettings} from "./physicsSettings";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";
import {SphereCollider} from "./sphereCollider";

const HALF_EXTENTS_STRIDE = AABBCollider.f32Width;
const HALF_X = 0, HALF_Y = 1, HALF_Z = 2;

type GatherSpan = ColumnSpan<"collider" | "localToWorld">;

export class ColliderGatherSystem extends System {
    private readonly spheres = this.createEntityQuery([SphereCollider, LocalToWorld]);
    private readonly aabbs = this.createEntityQuery([AABBCollider, LocalToWorld]);
    private readonly boxes = this.createEntityQuery([BoxCollider, LocalToWorld]);
    private gather: ColliderGather | undefined;
    private owners: ColliderOwners | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override priority(): number {
        return COLLIDER_GATHER_PRIORITY;
    }

    protected onCreate(): void {
        this.world.ensureSystemExists(BodyMembershipSystem);
    }

    onUpdate(): void {
        const physics = this.world.resources.getOrCreate(PhysicsWorld);
        this.owners = this.world.resources.getOrCreate(ColliderOwners);
        const ignoreZ = this.world.resources.tryGet(PhysicsSettings)?.ignoreZ === true;
        this.gather = physics.beginGather(this.world.time, ignoreZ, this.owners);
        this.spheres.stream({read: {collider: SphereCollider, localToWorld: LocalToWorld}}).consumeSpans(this.gatherSpheres);
        this.aabbs.stream({read: {collider: AABBCollider, localToWorld: LocalToWorld}}).consumeSpans(this.gatherAabbs);
        this.boxes.stream({read: {collider: BoxCollider, localToWorld: LocalToWorld}}).consumeSpans(this.gatherBoxes);
        physics.finishGather();
    }

    private readonly gatherSpheres = (span: GatherSpan): void => {
        const gather = this.gather!, owners = this.owners!, entities = span.entities;
        const radii = span.cols.collider!, matrices = span.cols.localToWorld!;
        for (let i = span.start; i < span.end; i++) gather.addSphere(owners.ownerOf(entities[i]), matrices, i << MAT4_FLOATS_SHIFT, radii[i]);
    };

    private readonly gatherAabbs = (span: GatherSpan): void => {
        const gather = this.gather!, owners = this.owners!, entities = span.entities;
        const halves = span.cols.collider!, matrices = span.cols.localToWorld!;
        for (let i = span.start; i < span.end; i++) {
            const h = i * HALF_EXTENTS_STRIDE;
            gather.addAabb(owners.ownerOf(entities[i]), matrices, i << MAT4_FLOATS_SHIFT, halves[h + HALF_X], halves[h + HALF_Y], halves[h + HALF_Z]);
        }
    };

    private readonly gatherBoxes = (span: GatherSpan): void => {
        const gather = this.gather!, owners = this.owners!, entities = span.entities;
        const halves = span.cols.collider!, matrices = span.cols.localToWorld!;
        for (let i = span.start; i < span.end; i++) {
            const h = i * HALF_EXTENTS_STRIDE;
            gather.addBox(owners.ownerOf(entities[i]), matrices, i << MAT4_FLOATS_SHIFT, halves[h + HALF_X], halves[h + HALF_Y], halves[h + HALF_Z]);
        }
    };
}
