import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND, Vec} from "@jsengine/engine/math";
import {AngularVelocity, Velocity} from "@jsengine/engine/motion";
import {AfterPhysicsSystemGroup, ContactEvents, PhysicsSettings} from "@jsengine/engine/physics";
import type {ReadonlyContactList} from "@jsengine/engine/physics";
import {Marble} from "./components";
import {FloorSurface, SurfaceKind} from "./pieceComponents";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/resources";
import type {SurfaceTuning} from "../generated/resources";
import {MarbleFlowSystem} from "./marbleFlow";

const FULL_STEER = 1;
const KEPT_WHOLE = 1;
const NO_PUSH = 0;
const MARBLE_ROWS = {write: {velocity: Velocity, spin: AngularVelocity}};

export class FloorSurfaceSystem extends System {
    private readonly touches = new ContactEvents(this, [Marble], {others: [FloorSurface]});
    private readonly surfaces = this.createEntityQuery([FloorSurface]);
    private readonly marbles = this.createEntityQuery([Marble, Velocity, AngularVelocity]);
    private _touching: SurfaceKind | undefined;
    private _kept = KEPT_WHOLE;
    private _counterX = NO_PUSH;
    private _counterZ = NO_PUSH;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleFlowSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.surfaces);
    }

    onUpdate(): void {
        const touches = this.touches.update(), state = this.world.resources.get(MarbleState);
        if (state.phase !== MarblePhase.Playing || state.paused) return;
        this._touching = undefined;
        this.findSurface(touches.entered);
        this.findSurface(touches.stayed);
        if (this._touching === undefined) return;
        const surfaces = this.world.resources.get(MarbleConfig).surfaces;
        this.prepare(this._touching === SurfaceKind.Sand ? surfaces.sand : surfaces.ice);
        this.marbles.stream(MARBLE_ROWS).consume(this.slow);
    }

    private findSurface(touching: ReadonlyContactList): void {
        const entities = this.world.entityManager;
        for (let k = 0; k < touching.count && this._touching !== SurfaceKind.Sand; k++) {
            this._touching = entities.getComponent<FloorSurface>(touching.otherAt(k), FloorSurface)?.kind ?? this._touching;
        }
    }

    private prepare(tuning: SurfaceTuning): void {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND, gravity = this.world.resources.getOrCreate(PhysicsSettings).gravityUnitsPerSecondSquared;
        const unsteered = (FULL_STEER - tuning.steerFraction) * seconds;
        this._kept = Math.exp(-tuning.extraDampingPerSecond * seconds);
        this._counterX = -Vec.x(gravity) * unsteered;
        this._counterZ = -Vec.z(gravity) * unsteered;
    }

    private readonly slow = ({velocity, spin}: {velocity: Velocity; spin: AngularVelocity}): void => {
        const kept = this._kept;
        velocity.xUnitsPerSecond = velocity.xUnitsPerSecond * kept + this._counterX;
        velocity.zUnitsPerSecond = velocity.zUnitsPerSecond * kept + this._counterZ;
        spin.xRadiansPerSecond *= kept;
        spin.yRadiansPerSecond *= kept;
        spin.zRadiansPerSecond *= kept;
    };
}
