import {SystemGroup} from "./systemGroup";
import {RootSystemGroup} from "./rootSystemGroup";

const SIMULATION_SYSTEM_GROUP_PRIORITY = 0;

export class SimulationSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override priority(): number {
        return SIMULATION_SYSTEM_GROUP_PRIORITY;
    }
}
