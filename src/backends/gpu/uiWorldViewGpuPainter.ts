import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {UiWorldViewShownFrame, worldViewPixelScaleOf} from "../../engine/ui/node/uiWorldView";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {isGpuWorldViewFrame} from "./gpuWorldViewFrame";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";

export interface GpuWorldViewPlacement {
    readonly frame: GpuWorldViewFrame;
    readonly pixelScale: number;
    readonly leftPx: number;
    readonly topPx: number;
    readonly visibleLeftPx: number;
    readonly visibleTopPx: number;
    readonly visibleRightPx: number;
    readonly visibleBottomPx: number;
}

export interface GpuWorldViewSink {
    placeFrame(view: object, placement: GpuWorldViewPlacement): void;
}

export function visibleWorldViewOf(area: SnappedUiRect, clip: SnappedUiRect, frameWidthPx: number, frameHeightPx: number, pixelScale: number, visible: SnappedUiRect): SnappedUiRect {
    return visible.set(
        Math.max(area.left, clip.left),
        Math.max(area.top, clip.top),
        Math.min(area.right, clip.right, area.left + frameWidthPx * pixelScale),
        Math.min(area.bottom, clip.bottom, area.top + frameHeightPx * pixelScale),
    );
}

export class UiWorldViewGpuPainter implements UiDrawPainter {
    private readonly _shown = new UiWorldViewShownFrame();
    private readonly _visible = new SnappedUiRect();

    public constructor(private readonly _view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer) {
    }

    public contentVersion(): number {
        return this._shown.versionOf(this._view);
    }

    public paint(): void {
    }

    public placeView(area: SnappedUiRect, clip: SnappedUiRect, sink: GpuWorldViewSink): void {
        const source = this._view.source;
        if (source === undefined) return;
        this._drawer.painted(this._view, area.right - area.left, area.bottom - area.top);
        const frame = source.frame;
        if (!isGpuWorldViewFrame(frame)) return;
        const pixelScale = worldViewPixelScaleOf(this._view);
        const visible = visibleWorldViewOf(area, clip, frame.widthPx, frame.heightPx, pixelScale, this._visible);
        if (!visible.isEmpty) {
            sink.placeFrame(this._view, {
                frame, pixelScale, leftPx: area.left, topPx: area.top, visibleLeftPx: visible.left, visibleTopPx: visible.top, visibleRightPx: visible.right, visibleBottomPx: visible.bottom,
            });
        }
        source.frameShown();
    }
}
