import {alsoOnRatioChange, atDevicePixels, withDevicePixelRatio} from "./devicePixelSurface";
import {pixelCanvasDisplayOptionsFromQuery} from "./framebufferFit";
import type {PixelCanvasDisplayOptions} from "./framebufferFit";
import {PixelCanvasDisplay} from "./pixelCanvasDisplay";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";

export class DevicePixelCanvasDisplay extends PixelCanvasDisplay {
    public constructor(container: HTMLElement, options: PixelCanvasDisplayOptions = {}) {
        super(container, atDevicePixels(options));
    }

    public override surfaceSize(): PixelSurfaceSize {
        return withDevicePixelRatio(super.surfaceSize(), this.shell);
    }

    public override onResize(listener: () => void): () => void {
        return alsoOnRatioChange(this.shell, super.onResize(listener), listener);
    }
}

export function pixelCanvasDisplayAtDevicePixels(container: HTMLElement, search: string): DevicePixelCanvasDisplay {
    return new DevicePixelCanvasDisplay(container, pixelCanvasDisplayOptionsFromQuery(search));
}
