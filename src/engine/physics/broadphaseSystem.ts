import {System} from "../core/system";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {BROADPHASE_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {PhysicsWorld} from "./physicsWorld";

export class BroadphaseSystem extends System {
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
        this.world.resources.getOrCreate(PhysicsWorld).updateBroadphase();
    }
}
