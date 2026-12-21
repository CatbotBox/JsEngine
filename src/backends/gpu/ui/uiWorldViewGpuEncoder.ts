import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";
import type {GpuWorldViewPlacement, GpuWorldViewSink} from "../uiWorldViewGpuPainter";
import {fitsUiGpuTexture} from "./uiGpuBatches";
import type {UiGpuBatches, UiGpuBatchTexture} from "./uiGpuBatches";
import {uiGpuTextureSizeOf} from "./uiGpuInstances";
import type {UiGpuInstances} from "./uiGpuInstances";
import {UiGpuWorldViewTexture} from "./uiGpuWorldViewTextures";

export type UiGpuWorldViewPlacement = (painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, encoder: UiWorldViewGpuEncoder) => boolean;

export function placeGpuWorldView(painter: UiDrawPainter, area: SnappedUiRect, clip: SnappedUiRect, encoder: UiWorldViewGpuEncoder): boolean {
    if (!(painter instanceof UiWorldViewGpuPainter)) return false;
    painter.placeView(area, clip, encoder);
    return true;
}

export class UiWorldViewGpuEncoder implements GpuWorldViewSink {
    private readonly _extent = new SnappedUiRect();
    private readonly _visible = new SnappedUiRect();

    public constructor(private readonly _instances: UiGpuInstances, private readonly _batches: UiGpuBatches) {
    }

    public placeFrame(view: object, placement: GpuWorldViewPlacement): void {
        const frame = placement.frame, bitmap = frame.bitmap, leftPx = placement.leftPx, topPx = placement.topPx;
        const extent = this._extent.set(leftPx, topPx, leftPx + frame.widthPx * placement.pixelScale, topPx + frame.heightPx * placement.pixelScale);
        const visible = this._visible.set(placement.visibleLeftPx, placement.visibleTopPx, placement.visibleRightPx, placement.visibleBottomPx);
        this.placeTexture(new UiGpuWorldViewTexture(view, frame), bitmap.width, bitmap.height, extent, visible);
    }

    public placeTexture(texture: UiGpuBatchTexture, textureWidthPx: number, textureHeightPx: number, extent: SnappedUiRect, visible: SnappedUiRect): void {
        if (visible.isEmpty || extent.isEmpty || !fitsUiGpuTexture(textureWidthPx, textureHeightPx)) return;
        this._batches.bind(texture, this._instances.count);
        this._instances.pushWorldView(extent.left, extent.top, extent.right, extent.bottom, visible, uiGpuTextureSizeOf(textureWidthPx, textureHeightPx));
    }
}
