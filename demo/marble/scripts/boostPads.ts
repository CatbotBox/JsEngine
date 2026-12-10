import {System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {asFloat32Array, MAT4_ELEMENT, MS_PER_SECOND} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import type {ReadonlyContactList} from "@jsengine/engine/physics";
import {LocalToWorld} from "@jsengine/engine/translation";
import {EFFECTS_BUS} from "./audioBuses";
import {BoostPad, Marble} from "./components";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";

const NO_PUSH = 0;
const NO_PADS = 0;
const MARBLE_ROWS = {write: {velocity: Velocity}};

export class BoostPadSystem extends System {
    private readonly touches = new ContactEvents(this, [Marble], {others: [BoostPad]});
    private readonly pads = this.createEntityQuery([BoostPad]);
    private readonly marbles = this.createEntityQuery([Marble, Velocity]);
    private _pushSeconds = NO_PUSH;
    private _maxSpeed = NO_PUSH;
    private _directionX = NO_PUSH;
    private _directionZ = NO_PUSH;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.pads);
    }

    onUpdate(): void {
        const touches = this.touches.update(), state = this.world.resources.get(MarbleState);
        if (state.phase !== MarblePhase.Playing || state.paused) return;
        const config = this.world.resources.get(MarbleConfig), tuning = config.boostPads;
        if (touches.entered.count > NO_PADS && config.sounds.boost !== undefined) AudioOneShot.play(this.world, config.sounds.boost, {volume: tuning.volume, bus: EFFECTS_BUS});
        this._pushSeconds = tuning.accelerationUnitsPerSecondSquared * this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._maxSpeed = tuning.maxSpeedUnitsPerSecond;
        this.pushAlong(touches.entered);
        this.pushAlong(touches.stayed);
    }

    private pushAlong(touching: ReadonlyContactList): void {
        for (let k = 0; k < touching.count; k++) {
            if (!this.aimAlong(touching.otherAt(k))) continue;
            this.marbles.stream(MARBLE_ROWS).consume(this.push);
        }
    }

    private aimAlong(pad: Entity): boolean {
        const localToWorld = this.world.entityManager.getComponent<LocalToWorld>(pad, LocalToWorld);
        if (localToWorld === undefined) return false;
        const matrix = asFloat32Array(localToWorld.matrix);
        const forwardX = matrix[MAT4_ELEMENT.m02], forwardZ = matrix[MAT4_ELEMENT.m22], length = Math.hypot(forwardX, forwardZ);
        if (length === NO_PUSH) return false;
        this._directionX = forwardX / length;
        this._directionZ = forwardZ / length;
        return true;
    }

    private readonly push = ({velocity}: {velocity: Velocity}): void => {
        const along = velocity.xUnitsPerSecond * this._directionX + velocity.zUnitsPerSecond * this._directionZ;
        const gain = Math.min(this._pushSeconds, this._maxSpeed - along);
        if (gain <= NO_PUSH) return;
        velocity.xUnitsPerSecond += this._directionX * gain;
        velocity.zUnitsPerSecond += this._directionZ * gain;
    };
}
