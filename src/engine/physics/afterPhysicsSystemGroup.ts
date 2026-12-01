import {RootSystemGroup} from "../core/rootSystemGroup";
import {SystemGroup} from "../core/systemGroup";
import {AFTER_PHYSICS_SYSTEM_GROUP_PRIORITY} from "./physicsPriorities";

export class AfterPhysicsSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override priority(): number {
        return AFTER_PHYSICS_SYSTEM_GROUP_PRIORITY;
    }
}
