import {LocalPosition} from "@jsengine/engine/translation";
import {FULL_TURN_RAD} from "@jsengine/engine/math";
import {Enemy} from "./enemyComponents";
import {Weaver} from "./enemyKindComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {EnemyBehaviourSystem} from "./enemyBehaviourSystem";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const HOLD_DISTANCE = 0;
const WEAVER_ROWS = {read: {enemy: Enemy}, write: {weaver: Weaver, position: LocalPosition}};

export class WeaverSystem extends EnemyBehaviourSystem {
    private _weavers = this.createEntityQuery([Weaver, Enemy, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._weavers);
    }

    onUpdate(): void {
        if (!this.startUpdate()) return;
        const targets = this._targets, stepSeconds = this._stepSeconds;
        this._weavers.stream(WEAVER_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, weavers = stores.weaver!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const weaver = weavers.get(i) as Weaver;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const ship = targets.nearestTo(x, y);
                const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
                const distance = Math.hypot(dx, dy);
                if (distance <= HOLD_DISTANCE) continue;
                weaver.phaseRad = (weaver.phaseRad + FULL_TURN_RAD * weaver.weaveFrequencyHz * stepSeconds) % FULL_TURN_RAD;
                const ux = dx / distance, uy = dy / distance;
                const forward = Math.min((enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds, distance);
                const sideways = Math.sin(weaver.phaseRad) * weaver.weaveSpeedUnitsPerSecond * stepSeconds;
                positions[p + POSITION_X] += ux * forward - uy * sideways;
                positions[p + POSITION_Y] += uy * forward + ux * sideways;
            }
        });
    }
}
