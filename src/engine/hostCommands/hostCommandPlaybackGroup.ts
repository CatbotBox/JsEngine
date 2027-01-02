import {PresentationSystemGroup} from "../core/presentationSystemGroup";
import type {System, SystemCtor} from "../core/system";
import {HostCommands} from "./hostCommands";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

export class HostCommandPlaybackGroup extends PresentationSystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup, TransformInterpolationCaptureSystem, RenderingSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EntityCommandBufferSystem];
    }

    override onUpdate(): void {
        this.world.resources.getOrCreate(HostCommands).playBack();
    }
}

export const HOST_COMMAND_SYSTEMS: readonly SystemCtor<System>[] = [HostCommandPlaybackGroup];
