import {LifetimeSystem} from "@jsengine/engine/motion";
import {simulationStepMs} from "../session";
import {SwarmConfig} from "../../generated/resources";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {SwarmMotionSystem} from "./motionSystem";

export class SwarmLifetimeSystem extends LifetimeSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmMotionSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        super.onCreate();
    }

    protected override stepMs(): number {
        return simulationStepMs(this.world);
    }
}
