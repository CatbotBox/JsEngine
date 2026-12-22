import {RenderCameraOverride} from "../../rendering/renderCameraOverride";
import {UiContentPassSystem} from "./uiContentPassSystem";
import {UiWorldView} from "./uiWorldView";
import {UiWorldViewDrawer} from "./uiWorldViewDrawer";
import type {UiWorldViewPainterFactory} from "./uiWorldViewDrawer";

export abstract class UiWorldViewPassSystem extends UiContentPassSystem {
    protected readonly drawer: UiWorldViewDrawer;

    protected constructor(createPainter: UiWorldViewPainterFactory) {
        super(UiWorldView);
        this.drawer = new UiWorldViewDrawer(this, createPainter);
    }

    override onUpdate(): void {
        if (this.world.resources.tryGet(RenderCameraOverride)?.uiEnabled === false) return;
        this.drawer.hideUnpainted();
    }
}
