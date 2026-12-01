import {RootSystemGroup} from "../core/rootSystemGroup";
import {SystemGroup} from "../core/systemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {System, SystemCtor} from "../core/system";

export class AfterPhysicsSystemGroup extends SystemGroup {
    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }
}
