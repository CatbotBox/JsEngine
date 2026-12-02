import {SystemGroup} from "../core/systemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {GcSystem} from "../core/gcSystem";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {System, SystemCtor} from "../core/system";

export class AfterPhysicsSystemGroup extends SystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [GcSystem, TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }
}
