import {INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedGhost, PredictedMotionSystem, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Velocity} from "@jsengine/engine/motion";
import {Bullet} from "../combat/combatComponents";
import {ShipWeaponSystem} from "./shipWeaponSystem";

const BULLET_VELOCITY_ROWS = {read: {bullet: Bullet}, write: {velocity: Velocity}};

export class BulletVelocitySystem extends System {
    private _bullets = this.createEntityQuery([Bullet, Velocity, PredictedGhost]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return PredictedSimulationGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipWeaponSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedMotionSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._bullets);
    }

    onUpdate(): void {
        this._bullets.stream(BULLET_VELOCITY_ROWS, INCLUDING_DISABLED).consume(({bullet, velocity}) => {
            if (velocity.xUnitsPerSecond === bullet.xUnitsPerSecond && velocity.yUnitsPerSecond === bullet.yUnitsPerSecond) return Unchanged;
            velocity.xUnitsPerSecond = bullet.xUnitsPerSecond;
            velocity.yUnitsPerSecond = bullet.yUnitsPerSecond;
            return undefined;
        });
    }
}
