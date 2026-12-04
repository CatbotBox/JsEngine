import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {worldViewPixelScaleOf} from "../../engine/ui/node/uiWorldView";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import type {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import type {GpuWorldViewBlits} from "./gpuWorldViewBlits";
import {isGpuWorldViewFrame} from "./gpuWorldViewFrame";

const UI_DEPTH = -Infinity;
const TRANSPARENT_PIXEL = 0;

export class UiWorldViewGpuPainter implements UiDrawPainter<PixelFramebuffer> {
    public constructor(private readonly _view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer, private readonly _blits: GpuWorldViewBlits) {
    }

    public paint(framebuffer: PixelFramebuffer, area: SnappedUiRect, clip: SnappedUiRect): void {
        const source = this._view.source;
        if (source === undefined) return;
        this._drawer.painted(this._view, area.right - area.left, area.bottom - area.top);
        const frame = source.frame;
        if (!isGpuWorldViewFrame(frame)) return;
        const pixelScale = worldViewPixelScaleOf(this._view);
        const left = Math.max(area.left, clip.left), top = Math.max(area.top, clip.top);
        const right = Math.min(area.right, clip.right, area.left + frame.widthPx * pixelScale);
        const bottom = Math.min(area.bottom, clip.bottom, area.top + frame.heightPx * pixelScale);
        if (left < right && top < bottom) {
            this.punchThrough(framebuffer, left, top, right, bottom);
            this._blits.queue(this._view, {frame, pixelScale, leftPx: area.left, topPx: area.top, visibleLeftPx: left, visibleTopPx: top, visibleRightPx: right, visibleBottomPx: bottom});
        }
        source.frameShown();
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
