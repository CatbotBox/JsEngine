import {NOTHING_CHANGED} from "./partialRedraw";
import type {PartialRedrawPass} from "./partialRedraw";
import type {PixelFrameArea} from "./pixelFrame";
import type {RenderPassCtor, RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesDrawer} from "../../engine/ui/lines/uiLinesDrawer";
import {UiContentPassSystem} from "../../engine/ui/node/uiContentPassSystem";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {UiLinesPixelPainter} from "./uiLinesPixelPainter";

export class UiLinesPixelPassSystem extends UiContentPassSystem implements PartialRedrawPass {
    public static readonly renderPass: RenderPassKind = "uiLines";

    protected readonly drawer = new UiLinesDrawer(this, lines => new UiLinesPixelPainter(lines));

    public constructor() {
        super(UiLines);
    }

    public changedAreaSinceLastFrame(): PixelFrameArea {
        return NOTHING_CHANGED;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }
}

export const PIXELS_UI_LINES_PASSES: readonly RenderPassCtor[] = [UiLinesPixelPassSystem];
