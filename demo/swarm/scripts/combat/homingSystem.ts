import {NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup, PhysicsWorld} from "@jsengine/engine/physics";
import {LocalPosition, LocalToWorld, MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "@jsengine/engine/translation";
import {Velocity} from "@jsengine/engine/motion";
import {FULL_TURN_RAD, MS_PER_SECOND} from "@jsengine/engine/math";
import {Bullet, Homing} from "./combatComponents";
import {Enemy} from "../enemies/enemyComponents";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/resources";
import {simulationStepMs} from "../session";
import {BulletHitSystem} from "./bulletHitSystem";

const HALF_TURN_RAD = Math.PI;
const HOMING_ROWS = {read: {homing: Homing, localToWorld: LocalToWorld}, write: {bullet: Bullet, velocity: Velocity}};

function wrappedAngle(angle: number): number {
    return angle - FULL_TURN_RAD * Math.floor((angle + HALF_TURN_RAD) / FULL_TURN_RAD);
}

export class HomingSystem extends System {
    private _homing = this.createEntityQuery([Homing, Bullet, Velocity, LocalToWorld]);
    private _physics!: PhysicsWorld;
    private _stepSeconds = 0;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BulletHitSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(PhysicsWorld);
        this.requireAnyForUpdate(this._homing);
    }

    onUpdate(): void {
        if (this.world.resources.get(SwarmState).phase !== SwarmPhase.Playing) return;
        this._physics = this.world.resources.get(PhysicsWorld);
        this._stepSeconds = simulationStepMs(this.world) / MS_PER_SECOND;
        this._homing.stream(HOMING_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const matrices = cols.localToWorld!, homings = stores.homing!, bullets = stores.bullet!, velocities = stores.velocity!;
            for (let i = start; i < end; i++) {
                const m = i << MAT4_FLOATS_SHIFT;
                this.steer(homings.get(i) as Homing, bullets.get(i) as Bullet, velocities.get(i) as Velocity, matrices[m + MAT4_TRANSLATION_X], matrices[m + MAT4_TRANSLATION_Y], matrices[m + MAT4_TRANSLATION_Z]);
            }
        });
    }

    private steer(homing: Homing, bullet: Bullet, velocity: Velocity, x: number, y: number, z: number): void {
        const physics = this._physics;
        const touching = physics.overlapSphere(x, y, z, homing.searchRadiusUnits);
        const hits = physics.hits;
        let found = false, targetX = 0, targetY = 0, nearestSquared = Number.POSITIVE_INFINITY;
        for (let k = 0; k < touching; k++) {
            const entity = physics.entityOf(hits[k]);
            const enemy = this.world.entityManager.getComponent<Enemy>(entity, Enemy);
            if (enemy === undefined || enemy.hitPoints <= 0) continue;
            const position = this.world.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
            if (position === undefined) continue;
            const dx = position.x - x, dy = position.y - y, squared = dx * dx + dy * dy;
            if (squared >= nearestSquared) continue;
            found = true;
            nearestSquared = squared;
            targetX = position.x;
            targetY = position.y;
        }
        if (!found) return;
        const vx = velocity.xUnitsPerSecond, vy = velocity.yUnitsPerSecond;
        const speed = Math.hypot(vx, vy), heading = Math.atan2(vy, vx);
        const turn = wrappedAngle(Math.atan2(targetY - y, targetX - x) - heading);
        const maxTurn = homing.turnRadPerSecond * this._stepSeconds;
        const steered = heading + Math.max(-maxTurn, Math.min(maxTurn, turn));
        velocity.xUnitsPerSecond = Math.cos(steered) * speed;
        velocity.yUnitsPerSecond = Math.sin(steered) * speed;
        bullet.xUnitsPerSecond = velocity.xUnitsPerSecond;
        bullet.yUnitsPerSecond = velocity.yUnitsPerSecond;
    }
}
