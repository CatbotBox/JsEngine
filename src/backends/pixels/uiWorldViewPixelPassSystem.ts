import {System} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiContentDrawers} from "../../engine/ui/uiContentDrawers";
import {UiWorldView} from "../../engine/ui/uiWorldView";
import {UiWorldViewDrawer} from "../../engine/ui/uiWorldViewDrawer";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {UiWorldViewPixelPainter} from "./uiWorldViewPixelPainter";

const PRIORITY_AFTER_UI_PASS = 102;

export class UiWorldViewPixelPassSystem extends System {
    public static readonly renderPass: RenderPassKind = "worldViews";

    private readonly _views = this.createEntityQuery([UiWorldView]);
    private readonly _drawer = new UiWorldViewDrawer(this, (view, drawer) => new UiWorldViewPixelPainter(view, drawer));

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override priority(): number {
        return PRIORITY_AFTER_UI_PASS;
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
