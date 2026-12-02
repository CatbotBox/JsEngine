import {System} from "../core/system";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import type {OwnerSnapshot} from "./ownerSnapshot";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";
import type {SystemCtor} from "../core/system";

export class BroadphaseSystem extends System {
    public partTreeInstaller: ((snapshot: OwnerSnapshot) => unknown) | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ColliderGatherSystem];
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
