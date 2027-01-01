import {LocalPosition} from "@jsengine/engine/translation";
import {Dasher, DasherPhase} from "./enemyKindComponents";
import {Enemy} from "./enemyComponents";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {EnemyBehaviourSystem} from "./enemyBehaviourSystem";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const HOLD_DISTANCE = 0;
const DASHER_ROWS = {read: {enemy: Enemy}, write: {dasher: Dasher, position: LocalPosition}};

export class DasherSystem extends EnemyBehaviourSystem {
    private _dashers = this.createEntityQuery([Dasher, Enemy, LocalPosition]);

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._dashers);
    }

    onUpdate(): void {
        if (!this.startUpdate()) return;
        const targets = this._targets, stepMs = this._stepMs, stepSeconds = this._stepSeconds;
        this._dashers.stream(DASHER_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, dashers = stores.dasher!, enemies = stores.enemy!;
            for (let i = start; i < end; i++) {
                const dasher = dashers.get(i) as Dasher;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const ship = targets.nearestTo(x, y);
                const dx = targets.xAt(ship) - x, dy = targets.yAt(ship) - y;
                const distance = Math.hypot(dx, dy);
                dasher.phaseRemainingMs -= stepMs;
                switch (dasher.phase) {
                    case DasherPhase.Drifting: {
                        if (distance > HOLD_DISTANCE) {
                            const step = Math.min((enemies.get(i) as Enemy).speedUnitsPerSecond * stepSeconds, distance) / distance;
                            positions[p + POSITION_X] += dx * step;
                            positions[p + POSITION_Y] += dy * step;
                        }
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.WindingUp;
                        dasher.phaseRemainingMs = dasher.windUpMs;
                        dasher.lungeX = distance > HOLD_DISTANCE ? dx / distance : HOLD_DISTANCE;
                        dasher.lungeY = distance > HOLD_DISTANCE ? dy / distance : HOLD_DISTANCE;
                        break;
                    }
                    case DasherPhase.WindingUp: {
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.Lunging;
                        dasher.phaseRemainingMs = dasher.lungeMs;
                        break;
                    }
                    case DasherPhase.Lunging: {
                        const step = dasher.lungeSpeedUnitsPerSecond * stepSeconds;
                        positions[p + POSITION_X] += dasher.lungeX * step;
                        positions[p + POSITION_Y] += dasher.lungeY * step;
                        if (dasher.phaseRemainingMs > 0) break;
                        dasher.phase = DasherPhase.Drifting;
                        dasher.phaseRemainingMs = dasher.driftMs;
                        break;
                    }
                }
            }
        });
    }
}
