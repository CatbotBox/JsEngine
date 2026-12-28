import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import type {PixelFrame} from "./pixelFrame";

export interface PixelPresenterSize {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly devicePixelRatio?: number;
}

const NO_PIXELS = 0;

export function hasNoPixels(size: PixelPresenterSize): boolean {
    return size.widthPx <= NO_PIXELS || size.heightPx <= NO_PIXELS;
}

export interface PixelPresenter {
    readonly overlaysScene?: boolean;
    readonly holdsPresentedFrame?: boolean;
    size(): PixelPresenterSize;
    onResize(listener: () => void): () => void;
    safeArea?(): CoveredScreenEdges | undefined;
    backlogged?(): boolean;
    onPresented?(listener: () => void): () => void;
    start(): void;
    stop(): void;
    dispose?(): void;
    present(frame: PixelFrame): void;
    repeatPresentedFrame?(): void;
    forgetPresentedFrame?(): void;
}
