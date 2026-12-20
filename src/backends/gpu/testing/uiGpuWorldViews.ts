import {World} from "../../../engine/core/world";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {UNSCALED_WORLD_VIEW, UiWorldView} from "../../../engine/ui/node/uiWorldView";
import {UiWorldViewDrawer} from "../../../engine/ui/node/uiWorldViewDrawer";
import type {UiWorldViewSource} from "../../../engine/ui/node/uiWorldViewSource";
import type {GpuWorldViewBlit, GpuWorldViewBlitSink} from "../gpuWorldViewBlits";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";

const UNSCALED_BITMAP = 1;

export class RecordingWorldViewBlits implements GpuWorldViewBlitSink {
    public readonly queued: GpuWorldViewBlit[] = [];

    public queue(_key: object, blit: GpuWorldViewBlit): void {
        this.queued.push(blit);
    }
}

export interface GpuWorldViewPainting {
    readonly painter: UiWorldViewGpuPainter;
    readonly view: UiWorldView;
    readonly blits: RecordingWorldViewBlits;
}

export function gpuWorldViewPainting(sourceOrNone: UiWorldViewSource | undefined, pixelScale: number = UNSCALED_WORLD_VIEW): GpuWorldViewPainting {
    const view = Object.assign(new UiWorldView(), {source: sourceOrNone, pixelScale});
    const blits = new RecordingWorldViewBlits();
    const drawer = new UiWorldViewDrawer(new World({platform: new MemoryPlatform()}), (shown, shownBy) => new UiWorldViewGpuPainter(shown, shownBy, blits));
    return {painter: new UiWorldViewGpuPainter(view, drawer, blits), view, blits};
}

export function bitmapWorldViewFrame(widthPx: number, heightPx: number, bitmapScale: number = UNSCALED_BITMAP): unknown {
    return {bitmap: {width: widthPx * bitmapScale, height: heightPx * bitmapScale}, widthPx, heightPx};
}
