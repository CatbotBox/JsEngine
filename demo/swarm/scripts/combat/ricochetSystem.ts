import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {Velocity} from "@jsengine/engine/motion";
import {Bullet, Ricochet} from "./combatComponents";
import {SwarmArena} from "../arena/arena";
import {SwarmMotionSystem} from "../flow/motionSystem";

const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const MIRROR = 2;
const RICOCHET_ROWS = {write: {ricochet: Ricochet, bullet: Bullet, velocity: Velocity, position: LocalPosition}};

function reflected(position: number, limit: number): number {
    return position > limit ? MIRROR * limit - position : -MIRROR * limit - position;
}

export class RicochetSystem extends System {
    private _bouncing = this.createEntityQuery([Ricochet, Bullet, Velocity, LocalPosition]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmMotionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._bouncing);
    }

    onUpdate(): void {
        const arena = this.world.resources.get(SwarmArena);
        const limitX = arena.halfWidthUnits, limitY = arena.halfHeightUnits;
        this._bouncing.stream(RICOCHET_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, ricochets = stores.ricochet!, bullets = stores.bullet!, velocities = stores.velocity!;
            for (let i = start; i < end; i++) {
                const ricochet = ricochets.get(i) as Ricochet;
                if (ricochet.remainingBounces <= 0) continue;
                const p = i * POSITION_STRIDE;
                const x = positions[p + POSITION_X], y = positions[p + POSITION_Y];
                const outsideX = Math.abs(x) > limitX, outsideY = Math.abs(y) > limitY;
                if (!outsideX && !outsideY) continue;
                const velocity = velocities.get(i) as Velocity, bullet = bullets.get(i) as Bullet;
                if (outsideX) {
                    positions[p + POSITION_X] = reflected(x, limitX);
                    velocity.xUnitsPerSecond = -velocity.xUnitsPerSecond;
                }
                if (outsideY) {
                    positions[p + POSITION_Y] = reflected(y, limitY);
                    velocity.yUnitsPerSecond = -velocity.yUnitsPerSecond;
                }
                bullet.xUnitsPerSecond = velocity.xUnitsPerSecond;
                bullet.yUnitsPerSecond = velocity.yUnitsPerSecond;
                ricochet.remainingBounces--;
            }
        });
    }
}
