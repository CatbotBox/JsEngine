import {LifetimeSystem} from "@jsengine/engine/motion";
import {simulationStepMs} from "../session";
import {SwarmConfig} from "../../generated/config";
import {SparkFadeSystem} from "../combat/sparkFadeSystem";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {SwarmMotionSystem} from "./motionSystem";

export class SwarmLifetimeSystem extends LifetimeSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmMotionSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SparkFadeSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        super.onCreate();
    }

    protected override stepMs(): number {
        return simulationStepMs(this.world);
    }
}
