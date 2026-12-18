import {System} from "../../engine/core";
import type {SystemCtor} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";
import {NOTHING_CHANGED} from "./partialRedraw";
import type {PartialRedrawPass} from "./partialRedraw";
import type {PixelFrameArea} from "./pixelFrame";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import {UiWorldView} from "../../engine/ui/node/uiWorldView";
import {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {UiPixelPassSystem} from "./uiPixelPassSystem";
import {UiWorldViewPixelPainter} from "./uiWorldViewPixelPainter";

export class UiWorldViewPixelPassSystem extends System implements RedrawAwarePass, PartialRedrawPass {
    public static readonly renderPass: RenderPassKind = "worldViews";

    private readonly _views = this.createEntityQuery([UiWorldView]);
    private readonly _drawer = new UiWorldViewDrawer(this, (view, drawer) => new UiWorldViewPixelPainter(view, drawer));

    public drawsSameAsLastFrame(): boolean {
        return true;
    }

    public changedAreaSinceLastFrame(): PixelFrameArea {
        return NOTHING_CHANGED;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._views);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        if (this.world.resources.tryGet(RenderCameraOverride)?.uiEnabled === false) return;
        this._drawer.hideUnpainted();
    }
}
