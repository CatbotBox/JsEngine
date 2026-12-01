import {SystemGroup} from "./systemGroup";
import {RootSystemGroup} from "./rootSystemGroup";
import {InputSystem} from "../input/inputSystem";
import type {System, SystemCtor} from "./system";

export class SimulationSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }
}
