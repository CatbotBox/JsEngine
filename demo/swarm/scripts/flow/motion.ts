import {LifetimeSystem, MotionSystem} from "@jsengine/engine/motion";
import {simulationStepMs} from "../session";
import {SwarmConfig} from "../../generated/config";
import {EnemySeekSystem, WaveSystem} from "../waves/waves";
import {SceneShipRemovalSystem} from "../player/players";
import {SparkFadeSystem} from "../combat/combat";
import type {System, SystemCtor} from "@jsengine/engine/core";

export class SwarmMotionSystem extends MotionSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [SceneShipRemovalSystem, WaveSystem, EnemySeekSystem];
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
