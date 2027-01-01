import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {SwarmPhase, SwarmState} from "../../generated/resources";
import {simulationStepMs} from "../session";
import {ShipTargets, ShipTargetsSystem} from "../player/shipTargets";
import {EnemySeekSystem} from "./enemySeekSystem";

export abstract class EnemyBehaviourSystem extends System {
    protected _targets!: ShipTargets;
    protected _stepMs = 0;
    protected _stepSeconds = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipTargetsSystem, EnemySeekSystem];
    }

    protected startUpdate(): boolean {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing) return false;
        this._targets = this.world.resources.getOrCreate(ShipTargets);
        if (this._targets.count === 0) return false;
        this._stepMs = simulationStepMs(this.world);
        this._stepSeconds = this._stepMs / MS_PER_SECOND;
        return true;
    }
}
