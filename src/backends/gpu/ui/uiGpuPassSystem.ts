import {System} from "../../../engine/core";
import type {SystemCtor} from "../../../engine/core";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import type {RenderPassKind} from "../../../engine/rendering/renderPasses";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {UiRect} from "../../../engine/ui/node/uiRect";
import {NOTHING_CHANGED} from "../../pixels/partialRedraw";
import type {PartialRedrawPass} from "../../pixels/partialRedraw";
import type {PixelFrameArea} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {PixelPresenterResource} from "../../pixels/pixelPresenterResource";
import {backgroundColorOf, PixelRenderSettings} from "../../pixels/pixelRenderSettings";
import {PixelRenderSystemGroup} from "../../pixels/pixelRenderSystemGroup";
import {NO_COMMAND_KINDS, UiCommandKindsDrawnElsewhere} from "../../pixels/uiCommandKindsDrawnElsewhere";
import type {UiCommandKindClaim} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {selectedUiGlyphSource} from "../../pixels/uiGlyphPlacement";
import {UiPixelPassSystem} from "../../pixels/uiPixelPassSystem";
import {gpuFrameOf} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import type {GpuFrame} from "../gpuFrame";
import {UiWorldViewGpuPassSystem} from "../uiWorldViewGpuPassSystem";
import {drawsUiOnGpu} from "./uiGpuDrawParameter";
import {UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";

const NO_INSTANCES = 0;

export class UiGpuPassSystem extends System implements PartialRedrawPass, UiCommandKindClaim {
    public static readonly renderPass: RenderPassKind = "ui";

    private readonly _nodes = this.createEntityQuery([UiRect]);
    private readonly _builder = new UiGpuInstanceBuilder();
    private readonly _pixelFontGlyphs = new PixelFontGlyphSource();
    private _gpu!: GpuDeviceResource;
    private _drawing: UiGpuDrawing | undefined;

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiPixelPassSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiWorldViewGpuPassSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._nodes);
        this._gpu = GpuDeviceResource.deviceOf(this.world);
        this.world.resources.getOrCreate(UiCommandKindsDrawnElsewhere).add(this);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiCommandKindsDrawnElsewhere)?.remove(this);
        this._drawing?.dispose();
        this._drawing = undefined;
    }

    public changedAreaSinceLastFrame(): PixelFrameArea {
        return NOTHING_CHANGED;
    }

    public claimedCommandKinds(): number {
        return this.enabled && drawsUiOnGpu(this.world) ? this._builder.drawnCommandKinds : NO_COMMAND_KINDS;
    }

    public claimsPainter(painterOrNone: UiDrawPainter | undefined): boolean {
        return this._builder.drawsPainter(painterOrNone);
    }

    onUpdate() {
        const resources = this.world.resources;
        if (!drawsUiOnGpu(this.world) || resources.tryGet(RenderCameraOverride)?.uiEnabled === false) return;
        const framebuffer = resources.tryGet(PixelFramebuffer), list = resources.tryGet(UiDrawList);
        if (framebuffer === undefined || list === undefined) return;
        const widthPx = framebuffer.widthPx, heightPx = framebuffer.heightPx;
        const builder = this._builder;
        const instances = builder.build(list, widthPx, heightPx, framebuffer.pixelsPerScreenUnitX, selectedUiGlyphSource(this.world, this._pixelFontGlyphs));
        if (instances.count === NO_INSTANCES) {
            this._drawing?.drawNoInstances();
            return;
        }
        const frame = this.presentedFrame();
        const pass = frame.beginUnderlay(backgroundColorOf(resources.tryGet(PixelRenderSettings)), widthPx, heightPx);
        this.drawing().draw(pass, frame, instances, builder.batches, builder.atlas, widthPx, heightPx);
        pass.end();
    }

    private drawing(): UiGpuDrawing {
        return this._drawing ??= new UiGpuDrawing(this._gpu.device);
    }

    private presentedFrame(): GpuFrame {
        const presenter = this.world.resources.tryGet(PixelPresenterResource)?.presenter;
        return (presenter === undefined ? undefined : gpuFrameOf(presenter)) ?? this._gpu.frame;
    }
}
