import {RootSystemGroup} from "../core/rootSystemGroup";
import {SystemGroup} from "../core/systemGroup";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import type {TokenOrCtor} from "../util/tokenUtils";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";
import {PHYSICS_SYSTEM_GROUP_PRIORITY} from "./physicsPriorities";
import {SphereCollider} from "./sphereCollider";

export class PhysicsSystemGroup extends SystemGroup {
    private readonly spheres = this.createEntityQuery([SphereCollider, LocalToWorld]);
    private readonly aabbs = this.createEntityQuery([AABBCollider, LocalToWorld]);
    private readonly boxes = this.createEntityQuery([BoxCollider, LocalToWorld]);
    private readonly bodies = this.createEntityQuery([PhysicsBody]);

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override priority(): number {
        return PHYSICS_SYSTEM_GROUP_PRIORITY;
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
