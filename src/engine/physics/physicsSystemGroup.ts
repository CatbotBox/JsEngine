import {RootSystemGroup} from "../core/rootSystemGroup";
import {SystemGroup} from "../core/systemGroup";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import type {TokenOrCtor} from "../util/tokenUtils";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";
import {SphereCollider} from "./sphereCollider";
import {AfterPhysicsSystemGroup} from "./afterPhysicsSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {System, SystemCtor} from "../core/system";

export class PhysicsSystemGroup extends SystemGroup {
    private readonly spheres = this.createEntityQuery([SphereCollider, LocalToWorld]);
    private readonly aabbs = this.createEntityQuery([AABBCollider, LocalToWorld]);
    private readonly boxes = this.createEntityQuery([BoxCollider, LocalToWorld]);
    private readonly bodies = this.createEntityQuery([PhysicsBody]);

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [AfterPhysicsSystemGroup, TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }

    public addColliderType(colliderType: TokenOrCtor): void {
        this.requireAnyForUpdate([colliderType, LocalToWorld]);
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.spheres);
        this.requireAnyForUpdate(this.aabbs);
        this.requireAnyForUpdate(this.boxes);
        this.requireAnyForUpdate(this.bodies);
        this.world.ensureSystemExists(LocalToWorldSystem);
    }
}
