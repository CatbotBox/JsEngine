import {System} from "../../../engine/core";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import type {RedrawAwarePass} from "../../../engine/rendering/frameRedraw";
import type {RenderPassCtor, RenderPassKind} from "../../../engine/rendering/renderPasses";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import {UiDrawListSystem} from "../../../engine/ui/node/uiDrawListSystem";
import {UiDrawnFrame} from "../../../engine/ui/node/uiDrawnFrame";
import {UiLayoutSystem} from "../../../engine/ui/node/uiLayoutSystem";
import {UiRect} from "../../../engine/ui/node/uiRect";
import {NOTHING_CHANGED} from "../../pixels/partialRedraw";
import type {PartialRedrawPass} from "../../pixels/partialRedraw";
import type {PixelFrameArea} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {PixelPresenterResource} from "../../pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../../pixels/pixelRenderSystemGroup";
import {selectedUiGlyphSource} from "../../pixels/uiGlyphPlacement";
import {UiPixelScaleSnappingSystem} from "../../pixels/uiPixelScaleSnappingSystem";
import {gpuFrameOf} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import type {GpuFrame, GpuFrameUi} from "../gpuFrame";
import {UiGlyphAtlas} from "./uiGlyphAtlas";
import {UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";
import {UiGpuPainterEncoders} from "./uiGpuPainterEncoders";

const NO_INSTANCES = 0;

export class UiGpuPassSystem extends System implements RedrawAwarePass, PartialRedrawPass, GpuFrameUi {
    public static readonly renderPass: RenderPassKind = "ui";

    private readonly _nodes = this.createEntityQuery([UiRect]);
    private _encoders!: UiGpuPainterEncoders;
    private _builder!: UiGpuInstanceBuilder;
    private readonly _pixelFontGlyphs = new PixelFontGlyphSource();
    private readonly _drawn = new UiDrawnFrame();
    private _gpu!: GpuDeviceResource;
    private _drawing: UiGpuDrawing | undefined;
    private _builtWidthPx = 0;
    private _builtHeightPx = 0;

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this.world.ensureSystemExists(UiPixelScaleSnappingSystem);
        this.world.ensureSystemExists(UiLayoutSystem);
        this.world.ensureSystemExists(UiDrawListSystem);
        this._gpu = GpuDeviceResource.deviceOf(this.world);
        this._encoders = this.world.resources.getOrCreate(UiGpuPainterEncoders);
        this._builder = new UiGpuInstanceBuilder(new UiGlyphAtlas(), this._encoders);
    }

    protected override onDestroy(): void {
        this._drawing?.dispose();
        this._drawing = undefined;
    }

    public drawsSameAsLastFrame(): boolean {
        const list = this.world.resources.tryGet(UiDrawList);
        return this._drawn.drawsSame(list, this.drawsUi(), this.drawnContext(list));
    }

    public changedAreaSinceLastFrame(): PixelFrameArea {
        return NOTHING_CHANGED;
    }

    onUpdate() {
        const resources = this.world.resources;
        const list = resources.tryGet(UiDrawList), drawsUi = this.drawsUi();
        this._drawn.remember(list, drawsUi, this.drawnContext(list));
        if (!drawsUi) return;
        const framebuffer = resources.tryGet(PixelFramebuffer);
        if (framebuffer === undefined || list === undefined) return;
        const widthPx = framebuffer.widthPx, heightPx = framebuffer.heightPx;
        const builder = this._builder;
        const instances = builder.build(list, widthPx, heightPx, framebuffer.pixelsPerScreenUnitX, selectedUiGlyphSource(this.world, this._pixelFontGlyphs));
        for (const command of builder.drawnPainterCommands) this._drawn.rememberPainter(command, list.painters[command]);
        if (instances.count === NO_INSTANCES) {
            this._drawing?.drawNoInstances();
            return;
        }
        this._builtWidthPx = widthPx;
        this._builtHeightPx = heightPx;
        this._drawing ??= new UiGpuDrawing(this._gpu.device);
        this.presentedFrame().drawUi(this);
    }

    public encodeUi(pass: GPURenderPassEncoder, frame: GpuFrame): void {
        const builder = this._builder;
        this._drawing?.draw(pass, frame, builder.instances, builder.batches, builder.atlas, this._builtWidthPx, this._builtHeightPx);
    }

    private drawsUi(): boolean {
        return this.world.resources.tryGet(RenderCameraOverride)?.uiEnabled !== false;
    }

    private drawnContext(list: UiDrawList | undefined): readonly unknown[] {
        return [selectedUiGlyphSource(this.world, this._pixelFontGlyphs), list?.textMetrics.painter, this._encoders.version];
    }

    private presentedFrame(): GpuFrame {
        const presenter = this.world.resources.tryGet(PixelPresenterResource)?.presenter;
        return (presenter === undefined ? undefined : gpuFrameOf(presenter)) ?? this._gpu.frame;
    }
}

export const GPU_UI_PASSES: readonly RenderPassCtor[] = [UiGpuPassSystem];
