import type {CellFrame} from "../../backends/cells/cellFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {CellSurfaceSize, PixelSurfaceSize} from "./worldWorkerProtocol";

interface WorldDisplaySurface {
    onResize(listener: () => void): () => void;
    showStatus(text: string): void;
    hideStatus(): void;
    showError(text: string): void;
}

export interface CellWorldDisplay extends WorldDisplaySurface {
    surfaceSize(): CellSurfaceSize;
    presentCells(frame: CellFrame, onPresented: () => void): void;
}

export interface PixelWorldDisplay extends WorldDisplaySurface {
    surfaceSize(): PixelSurfaceSize;
    presentPixels(frame: PixelFrame, onPresented: () => void): void;
}

export interface GpuWorldDisplay extends WorldDisplaySurface {
    surfaceSize(): PixelSurfaceSize;
    transferCanvas(): OffscreenCanvas;
    transferNewCanvas(): OffscreenCanvas;
    showScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void;
}

export type WorldDisplay = CellWorldDisplay | PixelWorldDisplay | GpuWorldDisplay;
