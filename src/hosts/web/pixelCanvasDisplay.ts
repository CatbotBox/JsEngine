import {CanvasPixelPresenter} from "../../backends/pixels/canvas/canvasPixelPresenter";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {FramebufferCanvasDisplay} from "./framebufferCanvasDisplay";
import {pixelCanvasDisplayOptionsFromQuery} from "./framebufferFit";
import type {FramebufferFit, PixelCanvasDisplayOptions} from "./framebufferFit";
import type {PixelWorldDisplay} from "./worldDisplay";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";

const VISIBLE = true;

export class PixelCanvasDisplay extends FramebufferCanvasDisplay<PixelFrame> implements PixelWorldDisplay {
    private readonly presenter: CanvasPixelPresenter<ImageData>;

    public constructor(container: HTMLElement, options: PixelCanvasDisplayOptions = {}, visible: boolean = VISIBLE) {
        super(container, options);
        this.presenter = new CanvasPixelPresenter<ImageData>({canvas: this.canvas, context: this.shell.context2d()});
        this.shell.mount(this.fit, visible);
    }

    public override surfaceSize(): PixelSurfaceSize {
        const {widthPx, heightPx} = this.presenter.size();
        return {kind: "pixels", widthPx, heightPx};
    }

    public override onResize(listener: () => void): () => void {
        return this.presenter.onResize(listener);
    }

    public presentPixels(frame: PixelFrame, onPresented: () => void): void {
        this.shell.present(frame, onPresented);
    }

    protected override draw(frame: PixelFrame): void {
        this.rememberScreenUnit(frame.pixelsPerScreenUnitX, frame.pixelsPerScreenUnitY);
        this.presenter.present(frame);
    }

    protected override discard(frame: PixelFrame): void {
        this.presenter.skip(frame);
    }

    protected override applyFit({widthPx, heightPx, cssWidthPx, cssHeightPx}: FramebufferFit): void {
        this.presenter.resize(widthPx, heightPx);
        this.setCssSize(cssWidthPx, cssHeightPx);
    }
}

export function pixelCanvasDisplayFromQuery(container: HTMLElement, search: string, visible: boolean = VISIBLE, defaultPixelScale?: number): PixelCanvasDisplay {
    return new PixelCanvasDisplay(container, pixelCanvasDisplayOptionsFromQuery(search, defaultPixelScale), visible);
}

export function pixelCanvasDisplayScaledBy(pixelScale: number): (container: HTMLElement, search: string) => PixelCanvasDisplay {
    return (container, search) => pixelCanvasDisplayFromQuery(container, search, VISIBLE, pixelScale);
}
