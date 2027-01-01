import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {asFloat32Array, MAT4_ELEMENT, MS_PER_SECOND} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import type {ReadonlyContactList} from "@jsengine/engine/physics";
import {LocalToWorld} from "@jsengine/engine/translation";
import {Marble} from "./components";
import {ConveyorBelt} from "./pieceComponents";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/resources";
import {BumperSystem} from "./bumpers";

const NO_PUSH = 0;
const NO_BELTS = 0;
const MARBLE_ROWS = {write: {velocity: Velocity}};

export class ConveyorSystem extends System {
    private readonly touches = new ContactEvents(this, [Marble], {others: [ConveyorBelt]});
    private readonly marbles = this.createEntityQuery([Marble, Velocity]);
    private _carrying = false;
    private _pushSeconds = NO_PUSH;
    private _beltSpeed = NO_PUSH;
    private _directionX = NO_PUSH;
    private _directionZ = NO_PUSH;

    public get carrying(): boolean {
        return this._carrying;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BumperSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const touches = this.touches.update(), state = this.world.resources.get(MarbleState);
        this._carrying = state.phase === MarblePhase.Playing && !state.paused && touches.entered.count + touches.stayed.count > NO_BELTS;
        if (!this._carrying) return;
        const tuning = this.world.resources.get(MarbleConfig).conveyors;
        this._pushSeconds = tuning.accelerationUnitsPerSecondSquared * this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._beltSpeed = tuning.beltUnitsPerSecond;
        this.carryAlong(touches.entered);
        this.carryAlong(touches.stayed);
    }

    private carryAlong(touching: ReadonlyContactList): void {
        for (let k = 0; k < touching.count; k++) {
            if (this.aimAlong(touching.otherAt(k))) this.marbles.stream(MARBLE_ROWS).consume(this.carry);
        }
    }

    private aimAlong(belt: Entity): boolean {
        const localToWorld = this.world.entityManager.getComponent<LocalToWorld>(belt, LocalToWorld);
        if (localToWorld === undefined) return false;
        const matrix = asFloat32Array(localToWorld.matrix);
        const forwardX = matrix[MAT4_ELEMENT.m02], forwardZ = matrix[MAT4_ELEMENT.m22], length = Math.hypot(forwardX, forwardZ);
        if (length === NO_PUSH) return false;
        this._directionX = forwardX / length;
        this._directionZ = forwardZ / length;
        return true;
    }

    private readonly carry = ({velocity}: {velocity: Velocity}): void => {
        const along = velocity.xUnitsPerSecond * this._directionX + velocity.zUnitsPerSecond * this._directionZ;
        const gain = Math.min(this._pushSeconds, this._beltSpeed - along);
        if (gain <= NO_PUSH) return;
        velocity.xUnitsPerSecond += this._directionX * gain;
        velocity.zUnitsPerSecond += this._directionZ * gain;
    };
}
