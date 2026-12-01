import {SystemGroup} from "./systemGroup";
import {RootSystemGroup} from "./rootSystemGroup";
import {InputSystem} from "../input/inputSystem";
import {SimulationSystemGroup} from "./simulationSystemGroup";
import type {System, SystemCtor} from "./system";

export class BeforeTranslationSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup];
    }
}
