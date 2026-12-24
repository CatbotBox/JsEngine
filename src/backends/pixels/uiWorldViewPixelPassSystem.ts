import type {System, SystemCtor} from "../../engine/core";
import {NOTHING_CHANGED} from "./partialRedraw";
import type {PartialRedrawPass} from "./partialRedraw";
import type {PixelFrameArea} from "./pixelFrame";
import type {RenderPassCtor, RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiWorldViewPassSystem} from "../../engine/ui/node/uiWorldViewPassSystem";
import {provideHostedPixels} from "./hostedPixelPresenter";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {UiPixelPassSystem} from "./uiPixelPassSystem";
import {UiWorldViewPixelPainter} from "./uiWorldViewPixelPainter";

export class UiWorldViewPixelPassSystem extends UiWorldViewPassSystem implements PartialRedrawPass {
    public static readonly renderPass: RenderPassKind = "worldViews";

    public constructor() {
        super((view, drawer) => new UiWorldViewPixelPainter(view, drawer));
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

    protected override onCreate(): void {
        super.onCreate();
        provideHostedPixels(this.world);
    }
}

export const PIXELS_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiWorldViewPixelPassSystem];
