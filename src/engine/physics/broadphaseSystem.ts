import {System} from "../core/system";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {BROADPHASE_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";

export class BroadphaseSystem extends System {
    public partTreeInstaller: ((snapshot: OwnerSnapshot) => unknown) | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override priority(): number {
        return BROADPHASE_PRIORITY;
    }

    protected onCreate(): void {
        this.world.ensureSystemExists(ColliderGatherSystem);
    }

    onUpdate(): void {
        const physics = this.world.resources.getOrCreate(PhysicsWorld);
        physics.finishGather();
        this.partTreeInstaller?.(physics.latestSnapshot);
        physics.updateBroadphase();
    }
}
