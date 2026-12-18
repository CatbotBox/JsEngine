import {SystemGroup} from "../../engine/core";
import type {System, SystemCtor} from "../../engine/core";
import {NOTHING_CHANGED} from "../pixels/partialRedraw";
import type {PartialRedrawPass} from "../pixels/partialRedraw";
import type {PixelFrameArea} from "../pixels/pixelFrame";
import {PixelRenderSystemGroup} from "../pixels/pixelRenderSystemGroup";
import {UiPixelPassSystem} from "../pixels/uiPixelPassSystem";
import {renderTargetDrawsWorld} from "../../engine/rendering/renderCameraOverride";

export class GpuSceneSystemGroup extends SystemGroup implements PartialRedrawPass {
    public changedAreaSinceLastFrame(): PixelFrameArea | undefined {
        if (!this.runningList.walking) this.applyOrderChanges();
        return this.runningList.systems.length === 0 ? NOTHING_CHANGED : undefined;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    override onUpdate() {
        if (renderTargetDrawsWorld(this.world)) super.onUpdate();
    }
}
