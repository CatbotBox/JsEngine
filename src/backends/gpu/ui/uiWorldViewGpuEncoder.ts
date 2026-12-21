import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";
import type {UiGpuPainterEncoder, UiGpuViewSink} from "./uiGpuPainterEncoders";
import {UiGpuWorldViewTexture} from "./uiGpuWorldViewTextures";

export class UiWorldViewGpuEncoder implements UiGpuPainterEncoder {
    private readonly _extent = new SnappedUiRect();
    private readonly _visible = new SnappedUiRect();

    public place(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, sink: UiGpuViewSink): boolean {
        if (!(painter instanceof UiWorldViewGpuPainter)) return false;
        const placement = painter.placedView(area, clip);
        if (placement === undefined) return true;
        const frame = placement.frame, bitmap = frame.bitmap, leftPx = placement.leftPx, topPx = placement.topPx;
        const extent = this._extent.set(leftPx, topPx, leftPx + frame.widthPx * placement.pixelScale, topPx + frame.heightPx * placement.pixelScale);
        const visible = this._visible.set(placement.visibleLeftPx, placement.visibleTopPx, placement.visibleRightPx, placement.visibleBottomPx);
        sink.placeViewTexture(new UiGpuWorldViewTexture(placement.view, frame), bitmap.width, bitmap.height, extent, visible);
        return true;
    }
}
