import type {UiDrawPainter} from "../../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import type {GpuWorldViewBlit, GpuWorldViewBlitSink} from "../gpuWorldViewBlits";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";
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

export class UiWorldViewGpuEncoder implements GpuWorldViewBlitSink {
    private readonly _extent = new SnappedUiRect();
    private readonly _visible = new SnappedUiRect();

    public constructor(private readonly _instances: UiGpuInstances, private readonly _batches: UiGpuBatches) {
    }

    public queue(key: object, blit: GpuWorldViewBlit): void {
        const frame = blit.frame, bitmap = frame.bitmap;
        const extent = this._extent.set(blit.leftPx, blit.topPx, blit.leftPx + frame.widthPx * blit.pixelScale, blit.topPx + frame.heightPx * blit.pixelScale);
        const visible = this._visible.set(blit.visibleLeftPx, blit.visibleTopPx, blit.visibleRightPx, blit.visibleBottomPx);
        this.placeTexture(new UiGpuWorldViewTexture(key, frame), bitmap.width, bitmap.height, extent, visible);
    }

    public placeTexture(texture: UiGpuBatchTexture, textureWidthPx: number, textureHeightPx: number, extent: SnappedUiRect, visible: SnappedUiRect): void {
        if (visible.isEmpty || extent.isEmpty || !fitsUiGpuTexture(textureWidthPx, textureHeightPx)) return;
        this._batches.bind(texture, this._instances.count);
        this._instances.pushWorldView(extent.left, extent.top, extent.right, extent.bottom, visible, uiGpuTextureSizeOf(textureWidthPx, textureHeightPx));
    }
}
