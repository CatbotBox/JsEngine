import {EntityCommandBufferSystem, System} from "../core";
import {InterpolatedTransform, InterpolatedTransformSnap} from "../translation/interpolatedTransform";
import {LocalToWorld} from "../translation/localToWorld";
import {MAT4_FLOATS_SHIFT} from "../math/mat4Layout";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import type {SystemCtor} from "../core/system";

const INTERPOLATED_TRANSFORM_FLOATS = InterpolatedTransform.f32Width;

export class TransformInterpolationCaptureSystem extends System {
    private readonly _interpolated = this.createEntityQuery([InterpolatedTransform, LocalToWorld]);
    private readonly _snaps = this.createEntityQuery([InterpolatedTransformSnap]);

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EntityCommandBufferSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._interpolated);
        this.requireAnyForUpdate(this._snaps);
    }

    onUpdate(): void {
        const tickCount = this.world.time.tickCount;
        this._interpolated.stream({
            read: {localToWorld: LocalToWorld},
            write: {interpolation: InterpolatedTransform},
            optional: {snap: InterpolatedTransformSnap},
        }).consumeSpans(({start, end, cols, stores}) => {
            const values = cols.interpolation!;
            const localToWorld = cols.localToWorld!;
            const restart = stores.snap !== undefined;
            for (let i = start; i < end; i++) {
                InterpolatedTransform.captureAt(values, i * INTERPOLATED_TRANSFORM_FLOATS, localToWorld, i << MAT4_FLOATS_SHIFT, tickCount, restart);
            }
        });
        this.removeSnaps();
    }

    private removeSnaps(): void {
        if (!this._snaps.hasEntity()) return;
        const buffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this._snaps.stream({read: {snap: InterpolatedTransformSnap}}).consumeSpans(({start, end, entities}) => {
            for (let i = start; i < end; i++) buffer.removeComponent(entities[i], InterpolatedTransformSnap);
        });
    }
}
