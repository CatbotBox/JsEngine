import {LifetimeSystem, MotionSystem} from "@jsengine/engine/motion";
import {LIFETIME_PRIORITY, MOTION_PRIORITY} from "./frameOrder";
import {simulationStepMs} from "./simulation";
import {SwarmConfig} from "../generated/config";

export class SwarmMotionSystem extends MotionSystem {
    override priority(): number {
        return MOTION_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        super.onCreate();
    }

    protected override stepMs(): number {
        return simulationStepMs(this.world);
    }
}

export class SwarmLifetimeSystem extends LifetimeSystem {
    override priority(): number {
        return LIFETIME_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        super.onCreate();
    }

    protected override stepMs(): number {
        return simulationStepMs(this.world);
    }
}
