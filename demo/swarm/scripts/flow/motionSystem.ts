import {MotionSystem} from "@jsengine/engine/motion";
import {simulationStepMs} from "../session";
import {SwarmConfig} from "../../generated/resources";
import {EnemySeekSystem} from "../enemies/enemySeekSystem";
import {WaveSystem} from "../waves/waveSystem";
import {SceneShipRemovalSystem} from "../player/sceneShipRemovalSystem";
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
