import {discardBitmapFrame} from "./bitmapFrame";
import type {BitmapFrame} from "./bitmapFrame";
import {FramebufferCanvasDisplay} from "./framebufferCanvasDisplay";
import {pixelCanvasDisplayOptionsFromQuery} from "./framebufferFit";
import type {PixelCanvasDisplayOptions} from "./framebufferFit";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";

const VISIBLE = true;
const BITMAP_RENDERER = "bitmaprenderer";

export interface BitmapWorldDisplay {
    surfaceSize(): PixelSurfaceSize;
    onResize(listener: () => void): () => void;
    presentBitmap(frame: BitmapFrame, onPresented: () => void): void;
    showStatus(text: string): void;
    hideStatus(): void;
    showError(text: string): void;
}

export class BitmapCanvasDisplay extends FramebufferCanvasDisplay<BitmapFrame> implements BitmapWorldDisplay {
    private context: ImageBitmapRenderingContext | undefined;

    public constructor(container: HTMLElement, options: PixelCanvasDisplayOptions = {}, visible: boolean = VISIBLE) {
        super(container, options);
        this.shell.mount(this.fit, visible);
    }

    public presentBitmap(frame: BitmapFrame, onPresented: () => void): void {
        this.shell.present(frame, onPresented);
    }

    protected override draw(frame: BitmapFrame): void {
        this.rememberScreenUnit(frame.pixelsPerScreenUnitX, frame.pixelsPerScreenUnitY);
        const context = this.context ??= this.canvas.getContext(BITMAP_RENDERER) ?? undefined;
        if (context === undefined) discardBitmapFrame(frame);
        else context.transferFromImageBitmap(frame.bitmap);
    }

    protected override discard(frame: BitmapFrame): void {
        discardBitmapFrame(frame);
    }
}

export function bitmapCanvasDisplayFromQuery(container: HTMLElement, search: string, visible: boolean = VISIBLE, defaultPixelScale?: number): BitmapCanvasDisplay {
    return new BitmapCanvasDisplay(container, pixelCanvasDisplayOptionsFromQuery(search, defaultPixelScale), visible);
}
