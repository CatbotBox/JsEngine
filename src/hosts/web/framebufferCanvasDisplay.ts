import {CanvasDisplay} from "./canvasDisplay";
import type {CellArea} from "./cellArea";
import {fitFramebuffer, NO_SCREEN_UNITS, PIXELATED_IMAGE_RENDERING} from "./framebufferFit";
import type {FramebufferFit, PixelCanvasDisplayOptions, ScreenUnitPx} from "./framebufferFit";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";

const NOT_FITTED_PX = 0;

export abstract class FramebufferCanvasDisplay<Frame> extends CanvasDisplay<Frame> {
    private widthPx = NOT_FITTED_PX;
    private heightPx = NOT_FITTED_PX;
    private screenUnit: ScreenUnitPx | undefined;

    protected constructor(container: HTMLElement, private readonly options: PixelCanvasDisplayOptions) {
        super(container);
        this.canvas.style.imageRendering = PIXELATED_IMAGE_RENDERING;
    }

    protected resizeCanvas(widthPx: number, heightPx: number): void {
        this.canvas.width = widthPx;
        this.canvas.height = heightPx;
    }

    public surfaceSize(): PixelSurfaceSize {
        return this.shell.withSafeArea({kind: "pixels", widthPx: this.widthPx, heightPx: this.heightPx});
    }

    // The screen unit comes from the last drawn frame, so before the first frame the area is 0x0 units.
    public cellArea(): CellArea {
        const unit = this.screenUnit;
        if (unit === undefined) return this.areaOf(NO_SCREEN_UNITS, NO_SCREEN_UNITS);
        const {widthPx, heightPx} = this.surfaceSize();
        return this.areaOf(widthPx / unit.x, heightPx / unit.y);
    }

    protected rememberScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void {
        this.screenUnit = {x: pixelsPerScreenUnitX, y: pixelsPerScreenUnitY};
    }

    protected readonly fit = (): void => this.applyFit(fitFramebuffer(this.shell.containerBounds(), this.shell.devicePixelRatio(), this.options));

    protected applyFit({widthPx, heightPx, cssWidthPx, cssHeightPx}: FramebufferFit): void {
        this.setCssSize(cssWidthPx, cssHeightPx);
        const resized = widthPx !== this.widthPx || heightPx !== this.heightPx;
        if (resized) {
            this.resizeCanvas(widthPx, heightPx);
            this.widthPx = widthPx;
            this.heightPx = heightPx;
        }
        this.shell.surfaceFitted(resized);
    }
}
