import {GpuCanvasPixelPresenter} from "../../backends/gpu/gpuCanvasPixelPresenter";
import type {GpuDeviceResource} from "../../backends/gpu/gpuDeviceResource";
import type {PageConnection} from "../../hosts/web/worldWorkerPlatform";
import type {GameViewBitmaps} from "./gameViewBitmaps";

export function gameViewGpuPresenter(page: PageConnection, gpu: GpuDeviceResource, bitmaps: GameViewBitmaps): GpuCanvasPixelPresenter {
    const surface = page.pixelPresenter();
    const canvasSurface = {
        size: () => surface.size(),
        onResize: (listener: () => void) => surface.onResize(listener),
        backlogged: () => bitmaps.backlogged(),
        onPresented: (listener: () => void) => bitmaps.onPresented(listener),
    };
    return new GpuCanvasPixelPresenter(canvasSurface, gpu, (pixelsPerScreenUnitX, pixelsPerScreenUnitY) => {
        page.showScreenUnit(pixelsPerScreenUnitX, pixelsPerScreenUnitY);
        const {widthPx, heightPx} = surface.size();
        bitmaps.present(page.gpuCanvas(), widthPx, heightPx);
    });
}
