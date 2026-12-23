import {FramebufferCanvasDisplay} from "./framebufferCanvasDisplay";
import {pixelCanvasDisplayOptionsFromQuery} from "./framebufferFit";
import type {PixelCanvasDisplayOptions} from "./framebufferFit";
import type {GpuWorldDisplay} from "./worldDisplay";

const VISIBLE = true;

export class GpuCanvasDisplay extends FramebufferCanvasDisplay<never> implements GpuWorldDisplay {
    private transferred = false;

    public constructor(container: HTMLElement, options: PixelCanvasDisplayOptions = {}, visible: boolean = VISIBLE) {
        super(container, options);
        this.shell.mount(this.fit, visible);
    }

    public hasFocus(): boolean {
        return this.shell.hasFocus();
    }

    public transferCanvas(): OffscreenCanvas {
        this.transferred = true;
        return this.canvas.transferControlToOffscreen();
    }

    public transferNewCanvas(): OffscreenCanvas {
        this.shell.replaceCanvas();
        return this.transferCanvas();
    }

    public showScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void {
        this.rememberScreenUnit(pixelsPerScreenUnitX, pixelsPerScreenUnitY);
        this.hideStatus();
    }

    protected override draw(): void {
    }

    protected override resizeCanvas(widthPx: number, heightPx: number): void {
        if (!this.transferred) super.resizeCanvas(widthPx, heightPx);
    }
}

export function gpuCanvasDisplayFromQuery(container: HTMLElement, search: string, defaultPixelScale?: number): GpuCanvasDisplay {
    return new GpuCanvasDisplay(container, pixelCanvasDisplayOptionsFromQuery(search, defaultPixelScale));
}

export function gpuCanvasDisplayScaledBy(pixelScale: number): (container: HTMLElement, search: string) => GpuCanvasDisplay {
    return (container, search) => gpuCanvasDisplayFromQuery(container, search, pixelScale);
}
