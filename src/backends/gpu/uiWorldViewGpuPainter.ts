import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {UiWorldViewShownFrame, worldViewPixelScaleOf} from "../../engine/ui/node/uiWorldView";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import type {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import type {GpuWorldViewBlits} from "./gpuWorldViewBlits";
import {isGpuWorldViewFrame} from "./gpuWorldViewFrame";

const UI_DEPTH = -Infinity;
const TRANSPARENT_PIXEL = 0;

export class UiWorldViewGpuPainter implements UiDrawPainter<PixelFramebuffer> {
    private readonly _shown = new UiWorldViewShownFrame();
    private readonly _visible = new SnappedUiRect();

    public constructor(private readonly _view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer, private readonly _blits: GpuWorldViewBlits) {
    }

    public contentVersion(): number {
        return this._shown.versionOf(this._view);
    }

    public stillShown(area: SnappedUiRect, clip: SnappedUiRect): void {
        this.queueBlit(area, clip);
        const source = this._view.source;
        if (source !== undefined && isGpuWorldViewFrame(source.frame)) source.frameShown();
    }

    public paint(framebuffer: PixelFramebuffer, area: SnappedUiRect, clip: SnappedUiRect, shapeClipOrNone?: SnappedUiRect): void {
        const source = this._view.source;
        if (source === undefined) return;
        const visible = this.queueBlit(area, shapeClipOrNone ?? clip);
        if (!isGpuWorldViewFrame(source.frame)) return;
        if (visible !== undefined) {
            const left = Math.max(visible.left, clip.left), top = Math.max(visible.top, clip.top), right = Math.min(visible.right, clip.right), bottom = Math.min(visible.bottom, clip.bottom);
            if (left < right && top < bottom) this.punchThrough(framebuffer, left, top, right, bottom);
        }
        source.frameShown();
    }

    private queueBlit(area: SnappedUiRect, clip: SnappedUiRect): SnappedUiRect | undefined {
        const source = this._view.source;
        if (source === undefined) return undefined;
        this._drawer.painted(this._view, area.right - area.left, area.bottom - area.top);
        const frame = source.frame;
        if (!isGpuWorldViewFrame(frame)) return undefined;
        const pixelScale = worldViewPixelScaleOf(this._view);
        const left = Math.max(area.left, clip.left), top = Math.max(area.top, clip.top);
        const right = Math.min(area.right, clip.right, area.left + frame.widthPx * pixelScale);
        const bottom = Math.min(area.bottom, clip.bottom, area.top + frame.heightPx * pixelScale);
        if (left >= right || top >= bottom) return undefined;
        this._blits.queue(this._view, {frame, pixelScale, leftPx: area.left, topPx: area.top, visibleLeftPx: left, visibleTopPx: top, visibleRightPx: right, visibleBottomPx: bottom});
        return this._visible.set(left, top, right, bottom);
    }

    private punchThrough(framebuffer: PixelFramebuffer, left: number, top: number, right: number, bottom: number): void {
        const pixels = framebuffer.pixels, depth = framebuffer.depth, stride = framebuffer.widthPx;
        for (let y = top; y < bottom; y++) {
            const start = y * stride + left, end = start + right - left;
            pixels.fill(TRANSPARENT_PIXEL, start, end);
            depth.fill(UI_DEPTH, start, end);
        }
        framebuffer.markDrawn(left, top, right, bottom);
    }
}
