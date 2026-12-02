import {PresentationSystemGroup} from "../core";
import {WorldSpaceRenderBoundsComputeSystem} from "./worldSpaceRenderBoundsComputeSystem";
import {TransformInterpolationCaptureSystem} from "./transformInterpolationCaptureSystem";
import {TransformInterpolationBlendSystem} from "./transformInterpolationBlendSystem";
import {TransformInterpolationRestoreSystem} from "./transformInterpolationRestoreSystem";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {System, SystemCtor} from "../core/system";

export class RenderingSystemGroup extends PresentationSystemGroup {
    public override onCreate(){
        this.world.ensureSystemExists(WorldSpaceRenderBoundsComputeSystem)
        this.world.ensureSystemExists(TransformInterpolationCaptureSystem)
        this.world.ensureSystemExists(TransformInterpolationBlendSystem)
        this.world.ensureSystemExists(TransformInterpolationRestoreSystem)
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EntityCommandBufferSystem];
    }
}