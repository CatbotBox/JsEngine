import {System} from "../../engine/core";
import type {SystemCtor} from "../../engine/core";
import {RenderCameraOverride} from "../../engine/rendering/renderCameraOverride";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import {UiWorldView} from "../../engine/ui/node/uiWorldView";
import {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {CellRenderSystemGroup} from "./cellRenderSystemGroup";
import {UiCellPassSystem} from "./uiCellPassSystem";
import {UiWorldViewCellPainter} from "./uiWorldViewCellPainter";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";

export class UiWorldViewCellPassSystem extends System implements RedrawAwarePass {
    public static readonly renderPass: RenderPassKind = "worldViews";

    private readonly _views = this.createEntityQuery([UiWorldView]);
    private readonly _drawer = new UiWorldViewDrawer(this, (view, drawer) => new UiWorldViewCellPainter(view, drawer));

    public drawsSameAsLastFrame(): boolean {
        return true;
    }

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiCellPassSystem];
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
