import {watchDevicePixelRatio} from "./canvasDisplayShell";
import type {PixelCanvasDisplayOptions} from "./framebufferFit";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";

export const ONE_DEVICE_PIXEL = 1;

export interface DevicePixelShell {
    devicePixelRatio(): number;
    window(): Window;
}

export function atDevicePixels(options: PixelCanvasDisplayOptions): PixelCanvasDisplayOptions {
    return {...options, devicePixelsPerFramebufferPixel: ONE_DEVICE_PIXEL};
}

export function withDevicePixelRatio(surface: PixelSurfaceSize, shell: DevicePixelShell): PixelSurfaceSize {
    return {...surface, devicePixelRatio: shell.devicePixelRatio()};
}

export function alsoOnRatioChange(shell: DevicePixelShell, stopWatchingSize: () => void, listener: () => void): () => void {
    const stopWatchingRatio = watchDevicePixelRatio(shell.window(), listener);
    return () => {
        stopWatchingSize();
        stopWatchingRatio();
    };
}
