import {commandBufferOf} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Scatter} from "./enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {simulationStepMs} from "../session";
import {EnemyBehaviourSystem} from "./enemyBehaviourSystem";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const SCATTER_ROWS = {write: {scatter: Scatter, position: LocalPosition}};

export class ScatterSystem extends EnemyBehaviourSystem {
    private _scattering = this.createEntityQuery([Scatter, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._scattering);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing) return;
        const stepMs = simulationStepMs(this.world), stepSeconds = stepMs / MS_PER_SECOND;
        const buffer = commandBufferOf(this.world);
        this._scattering.stream(SCATTER_ROWS).consumeSpans(({start, end, cols, stores, entities}) => {
            const positions = cols.position!, scatters = stores.scatter!;
            for (let i = start; i < end; i++) {
                const scatter = scatters.get(i) as Scatter;
                const p = i * POSITION_STRIDE;
                positions[p + POSITION_X] += scatter.xUnitsPerSecond * stepSeconds;
                positions[p + POSITION_Y] += scatter.yUnitsPerSecond * stepSeconds;
                scatter.remainingMs -= stepMs;
                if (scatter.remainingMs <= 0) buffer.removeComponent(entities[i], Scatter);
            }
        });
    }
}
