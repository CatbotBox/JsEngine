import {System} from "../../../engine/core";
import type {SystemCtor} from "../../../engine/core";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import type {RedrawAwarePass} from "../../../engine/rendering/frameRedraw";
import type {RenderPassKind} from "../../../engine/rendering/renderPasses";
import {PixelFontGlyphSource} from "../../../engine/rendering/text/pixelFontGlyphSource";
import {UiDrawList} from "../../../engine/ui/node/uiDrawList";
import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {UiDrawnFrame} from "../../../engine/ui/node/uiDrawnFrame";
import {UiRect} from "../../../engine/ui/node/uiRect";
import {NOTHING_CHANGED} from "../../pixels/partialRedraw";
import type {PartialRedrawPass} from "../../pixels/partialRedraw";
import type {PixelFrameArea} from "../../pixels/pixelFrame";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {PixelPresenterResource} from "../../pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../../pixels/pixelRenderSystemGroup";
import {NO_COMMAND_KINDS, UiCommandKindsDrawnElsewhere} from "../../pixels/uiCommandKindsDrawnElsewhere";
import type {UiCommandKindClaim} from "../../pixels/uiCommandKindsDrawnElsewhere";
import {selectedUiGlyphSource} from "../../pixels/uiGlyphPlacement";
import {UiPixelPassSystem} from "../../pixels/uiPixelPassSystem";
import {gpuFrameOf} from "../gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../gpuDeviceResource";
import type {GpuFrame, GpuFrameUi} from "../gpuFrame";
import {UiWorldViewGpuPassSystem} from "../uiWorldViewGpuPassSystem";
import {drawsUiOnGpu} from "./uiGpuDrawParameter";
import {UiGpuDrawing} from "./uiGpuDrawing";
import {UiGpuInstanceBuilder} from "./uiGpuInstanceBuilder";

const NO_INSTANCES = 0;

export class UiGpuPassSystem extends System implements RedrawAwarePass, PartialRedrawPass, UiCommandKindClaim, GpuFrameUi {
    public static readonly renderPass: RenderPassKind = "ui";

    private readonly _nodes = this.createEntityQuery([UiRect]);
    private readonly _builder = new UiGpuInstanceBuilder();
    private readonly _pixelFontGlyphs = new PixelFontGlyphSource();
    private readonly _drawn = new UiDrawnFrame();
    private _gpu!: GpuDeviceResource;
    private _drawing: UiGpuDrawing | undefined;
    private _builtWidthPx = 0;
    private _builtHeightPx = 0;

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

    public drawsSameAsLastFrame(): boolean {
        const list = this.world.resources.tryGet(UiDrawList);
        return this._drawn.drawsSame(list, this.drawsUi(), this.drawnContext(list));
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
        return drawsUiOnGpu(this.world) && this.world.resources.tryGet(RenderCameraOverride)?.uiEnabled !== false;
    }

    private drawnContext(list: UiDrawList | undefined): readonly unknown[] {
        return [selectedUiGlyphSource(this.world, this._pixelFontGlyphs), list?.textMetrics.painter];
    }

    private presentedFrame(): GpuFrame {
        const presenter = this.world.resources.tryGet(PixelPresenterResource)?.presenter;
        return (presenter === undefined ? undefined : gpuFrameOf(presenter)) ?? this._gpu.frame;
    }
}
