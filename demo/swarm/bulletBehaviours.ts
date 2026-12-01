import {System} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {Velocity} from "@jsengine/engine/motion";
import {Homing, Ricochet} from "./components";
import {maxEnemyRadiusUnits} from "./combat";
import {EnemyGrid} from "./enemyGrid";
import {HOMING_PRIORITY, RICOCHET_PRIORITY} from "./frameOrder";
import {SwarmPhase, SwarmState} from "./resources";
import {POSITION_STRIDE, POSITION_X, POSITION_Y, simulationStepMs, SwarmArena, WIDTH_UNITS_PER_SCREEN_UNIT_Y} from "./simulation";
import {MS_PER_SECOND, SwarmConfig} from "./config";

const MIRROR = 2;
const NO_TARGET = -1;
const FULL_TURN_RAD = 2 * Math.PI;
const HALF_TURN_RAD = Math.PI;

function reflected(position: number, limit: number): number {
    return position > limit ? MIRROR * limit - position : -MIRROR * limit - position;
}

function wrappedAngle(angle: number): number {
    return angle - FULL_TURN_RAD * Math.floor((angle + HALF_TURN_RAD) / FULL_TURN_RAD);
}

export class RicochetSystem extends System {
    private _bouncing = this.createEntityQuery([Ricochet, Velocity, LocalPosition]);

    override priority(): number {
        return RICOCHET_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._bouncing);
    }

    onUpdate(): void {
        const arena = this.world.resources.get(SwarmArena);
        const limitX = arena.halfWidthUnits, limitY = arena.halfHeightUnits;
        this._bouncing.stream({write: {ricochet: Ricochet, velocity: Velocity, position: LocalPosition}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, ricochets = stores.ricochet!, velocities = stores.velocity!;
            for (let i = start; i < end; i++) {
                const ricochet = ricochets.get(i) as Ricochet;
                if (ricochet.remainingBounces <= 0) continue;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const outsideX = Math.abs(x) > limitX, outsideY = Math.abs(y) > limitY;
                if (!outsideX && !outsideY) continue;
                const velocity = velocities.get(i) as Velocity;
                if (outsideX) {
                    positions[p + POSITION_X] = reflected(x, limitX);
                    velocity.xUnitsPerSecond = -velocity.xUnitsPerSecond;
                }
                if (outsideY) {
                    positions[p + POSITION_Y] = reflected(y, limitY);
                    velocity.yUnitsPerSecond = -velocity.yUnitsPerSecond;
                }
                ricochet.remainingBounces--;
            }
        });
    }
}

export class HomingSystem extends System {
    private _homing = this.createEntityQuery([Homing, Velocity, LocalPosition]);

    override priority(): number {
        return HOMING_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(EnemyGrid);
        this.requireAnyForUpdate(this._homing);
    }

    onUpdate(): void {
        const grid = this.world.resources.get(EnemyGrid);
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing || grid.count === 0) return;
        const stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        const maxEnemyRadius = maxEnemyRadiusUnits(this.world, grid);
        this._homing.stream({read: {homing: Homing, position: LocalPosition}, write: {velocity: Velocity}}).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, homings = stores.homing!, velocities = stores.velocity!;
            for (let i = start; i < end; i++) {
                const homing = homings.get(i) as Homing;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y] * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const touching = grid.gatherTouching(x, y, homing.searchRadiusUnits, maxEnemyRadius);
                let nearest = NO_TARGET, nearestSquared = Number.POSITIVE_INFINITY;
                for (let k = 0; k < touching; k++) {
                    const index = grid.candidates[k];
                    const dx = grid.x[index] - x, dy = grid.y[index] - y;
                    const squared = dx * dx + dy * dy;
                    if (squared < nearestSquared) {
                        nearest = index;
                        nearestSquared = squared;
                    }
                }
                if (nearest === NO_TARGET) continue;
                const velocity = velocities.get(i) as Velocity;
                const vx = velocity.xUnitsPerSecond, vy = velocity.yUnitsPerSecond * WIDTH_UNITS_PER_SCREEN_UNIT_Y;
                const speed = Math.hypot(vx, vy);
                const heading = Math.atan2(vy, vx);
                const turn = wrappedAngle(Math.atan2(grid.y[nearest] - y, grid.x[nearest] - x) - heading);
                const maxTurn = homing.turnRadPerSecond * stepSeconds;
                const steered = heading + Math.max(-maxTurn, Math.min(maxTurn, turn));
                velocity.xUnitsPerSecond = Math.cos(steered) * speed;
                velocity.yUnitsPerSecond = Math.sin(steered) * speed / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
            }
        });
    }
}
