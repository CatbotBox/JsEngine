import {System} from "../../engine/core";
import type {SystemCtor} from "../../engine/core";
import type {RedrawAwarePass} from "../../engine/rendering/frameRedraw";
import {NOTHING_CHANGED} from "./partialRedraw";
import type {PartialRedrawPass} from "./partialRedraw";
import type {PixelFrameArea} from "./pixelFrame";
import type {RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesDrawer} from "../../engine/ui/lines/uiLinesDrawer";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {UiPixelPassSystem} from "./uiPixelPassSystem";
import {UiLinesPixelPainter} from "./uiLinesPixelPainter";

export class UiLinesPixelPassSystem extends System implements RedrawAwarePass, PartialRedrawPass {
    public static readonly renderPass: RenderPassKind = "uiLines";

    private readonly _lines = this.createEntityQuery([UiLines]);
    private readonly _drawer = new UiLinesDrawer(this, lines => new UiLinesPixelPainter(lines));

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
        this.requireAnyForUpdate(this._lines);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
    }
}
