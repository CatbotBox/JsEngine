import {SystemGroup} from "../core/systemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {System, SystemCtor} from "../core/system";

export class AfterPhysicsSystemGroup extends SystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
    }
}
