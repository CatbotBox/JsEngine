import type {System, SystemCtor} from "../../engine/core";
import type {RenderPassCtor, RenderPassKind} from "../../engine/rendering/renderPasses";
import {UiWorldViewPassSystem} from "../../engine/ui/node/uiWorldViewPassSystem";
import {NOTHING_CHANGED} from "../pixels/partialRedraw";
import type {PartialRedrawPass} from "../pixels/partialRedraw";
import type {PixelFrameArea} from "../pixels/pixelFrame";
import {PixelRenderSystemGroup} from "../pixels/pixelRenderSystemGroup";
import {provideHostedGpu} from "./hostedGpuWorlds";
import {UiGpuPainterEncoders} from "./ui/uiGpuPainterEncoders";
import {UiGpuPassSystem} from "./ui/uiGpuPassSystem";
import {UiWorldViewGpuEncoder} from "./ui/uiWorldViewGpuEncoder";
import {UiWorldViewGpuPainter} from "./uiWorldViewGpuPainter";

export class UiWorldViewGpuPassSystem extends UiWorldViewPassSystem implements PartialRedrawPass {
    public static readonly renderPass: RenderPassKind = "worldViews";

    private readonly _encoder = new UiWorldViewGpuEncoder();

    public constructor() {
        super((view, drawer) => new UiWorldViewGpuPainter(view, drawer));
    }

    public changedAreaSinceLastFrame(): PixelFrameArea {
        return NOTHING_CHANGED;
    }

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiGpuPassSystem];
    }

    protected override onCreate() {
        super.onCreate();
        this.world.resources.getOrCreate(UiGpuPainterEncoders).add(this._encoder);
        provideHostedGpu(this.world);
    }

    protected override onDestroy(): void {
        super.onDestroy();
        this.world.resources.tryGet(UiGpuPainterEncoders)?.remove(this._encoder);
    }
}

export const GPU_UI_WORLD_VIEW_PASSES: readonly RenderPassCtor[] = [UiWorldViewGpuPassSystem];
