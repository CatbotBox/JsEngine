import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import type {PixelFrame} from "../pixels/pixelFrame";
import type {PixelPresenter, PixelPresenterSize} from "../pixels/pixelPresenter";
import type {GpuDeviceResource} from "./gpuDeviceResource";
import {FRAME_REPEATED} from "./gpuFrame";
import type {GpuFrame} from "./gpuFrame";

export const MAX_GPU_FRAMES_IN_FLIGHT = 2;

export type ScreenUnitReport = (pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number) => void;

export type GpuCanvasPresenterSurface = Pick<PixelPresenter, "size" | "onResize" | "safeArea" | "backlogged" | "onPresented" | "repeatPresentedFrame">;

export type GpuCanvasPresenterFactory = (canvas: OffscreenCanvas, surface: GpuCanvasPresenterSurface, reportScreenUnit: ScreenUnitReport) => PixelPresenter;

export class GpuCanvasPixelPresenter implements PixelPresenter {
    public readonly overlaysScene = true;
    public readonly holdsPresentedFrame = true;

    public constructor(
        private readonly surface: GpuCanvasPresenterSurface,
        private readonly gpu: GpuDeviceResource,
        private readonly reportScreenUnit: ScreenUnitReport,
        public readonly frame: GpuFrame = gpu.frame,
    ) {
    }

    public size(): PixelPresenterSize {
        return this.surface.size();
    }

    public onResize(listener: () => void): () => void {
        return this.surface.onResize(listener);
    }

    public safeArea(): CoveredScreenEdges | undefined {
        return this.surface.safeArea?.();
    }

    public backlogged(): boolean {
        return this.frame.framesInFlight >= MAX_GPU_FRAMES_IN_FLIGHT || this.surface.backlogged?.() === true;
    }

    public onPresented(listener: () => void): () => void {
        const stopWatchingFrame = this.frame.onPresented(listener);
        const stopWatchingSurface = this.surface.onPresented?.(listener);
        return () => {
            stopWatchingFrame();
            stopWatchingSurface?.();
        };
    }

    public start(): void {
    }

    public stop(): void {
    }

    public dispose(): void {
        if (this.frame === this.gpu.frame) this.gpu.dispose();
        else this.frame.dispose();
    }

    public present(frame: PixelFrame): void {
        if (this.frame.finish(frame) === FRAME_REPEATED) this.repeatPresentedFrame();
        else this.reportScreenUnit(frame.pixelsPerScreenUnitX, frame.pixelsPerScreenUnitY);
    }

    public repeatPresentedFrame(): void {
        this.surface.repeatPresentedFrame?.();
    }

    public forgetPresentedFrame(): void {
        this.frame.forgetPresentedFrame();
    }
}

export function gpuFrameOf(presenter: PixelPresenter): GpuFrame | undefined {
    return presenter instanceof GpuCanvasPixelPresenter ? presenter.frame : undefined;
}

export function gpuCanvasPresenterFactory(gpu: GpuDeviceResource): GpuCanvasPresenterFactory {
    return (canvas, surface, reportScreenUnit) => new GpuCanvasPixelPresenter(surface, gpu, reportScreenUnit, gpu.frameOn(canvas));
}
