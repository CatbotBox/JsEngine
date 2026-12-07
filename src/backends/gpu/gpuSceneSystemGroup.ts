import {SystemGroup} from "../../engine/core";
import type {System, SystemCtor} from "../../engine/core";
import {PixelRenderSystemGroup} from "../pixels/pixelRenderSystemGroup";
import {UiPixelPassSystem} from "../pixels/uiPixelPassSystem";
import {renderTargetDrawsWorld} from "../../engine/rendering/renderCameraOverride";

export class GpuSceneSystemGroup extends SystemGroup {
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
