import type {PixelSurfaceSize} from "../../hosts/web/worldWorkerProtocol";

const NO_PIXELS = 0;
const SHOWN = true;

export const HIDDEN_PIXEL_SURFACE: PixelSurfaceSize = {kind: "pixels", widthPx: NO_PIXELS, heightPx: NO_PIXELS};

export class ViewportShown {
    private current = SHOWN;
    private readonly listeners = new Set<() => void>();

    public set(shown: boolean): void {
        if (shown === this.current) return;
        this.current = shown;
        for (const listener of [...this.listeners]) listener();
    }

    public surfaceOf(surfaceSize: () => PixelSurfaceSize): PixelSurfaceSize {
        return this.current ? surfaceSize() : HIDDEN_PIXEL_SURFACE;
    }

    public onResize(watchResize: (listener: () => void) => () => void, listener: () => void): () => void {
        const stopWatchingResize = watchResize(() => {
            if (this.current) listener();
        });
        this.listeners.add(listener);
        return () => {
            stopWatchingResize();
            this.listeners.delete(listener);
        };
    }
}
