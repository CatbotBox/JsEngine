import {World} from "../../../engine/core/world";
import {MemoryPlatform} from "../../../engine/testing/memoryPlatform";
import {UNSCALED_WORLD_VIEW, UiWorldView} from "../../../engine/ui/node/uiWorldView";
import {UiWorldViewDrawer} from "../../../engine/ui/node/uiWorldViewDrawer";
import type {UiWorldViewSource} from "../../../engine/ui/node/uiWorldViewSource";
import {UiGlyphAtlas} from "../ui/uiGlyphAtlas";
import {UiGpuInstanceBuilder} from "../ui/uiGpuInstanceBuilder";
import {UiWorldViewGpuEncoder} from "../ui/uiWorldViewGpuEncoder";
import {UiWorldViewGpuPainter} from "../uiWorldViewGpuPainter";

const UNSCALED_BITMAP = 1;

export interface GpuWorldViewPainting {
    readonly painter: UiWorldViewGpuPainter;
    readonly view: UiWorldView;
}

export function gpuWorldViewPainting(sourceOrNone: UiWorldViewSource | undefined, pixelScale: number = UNSCALED_WORLD_VIEW): GpuWorldViewPainting {
    const view = Object.assign(new UiWorldView(), {source: sourceOrNone, pixelScale});
    const drawer = new UiWorldViewDrawer(new World({platform: new MemoryPlatform()}), (shown, shownBy) => new UiWorldViewGpuPainter(shown, shownBy));
    return {painter: new UiWorldViewGpuPainter(view, drawer), view};
}

export function bitmapWorldViewFrame(widthPx: number, heightPx: number, bitmapScale: number = UNSCALED_BITMAP): unknown {
    return {bitmap: {width: widthPx * bitmapScale, height: heightPx * bitmapScale}, widthPx, heightPx};
}

export function gpuWorldViewBuilder(): UiGpuInstanceBuilder {
    return new UiGpuInstanceBuilder(new UiGlyphAtlas(), {encoders: [new UiWorldViewGpuEncoder()]});
}
