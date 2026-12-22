import {CanvasPixelPresenter} from "../../backends/pixels/canvas/canvasPixelPresenter";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {CanvasDisplayShell} from "./canvasDisplayShell";
import type {CellArea} from "./cellArea";
import type {PixelWorldDisplay} from "./worldDisplay";
import type {PixelSurfaceSize} from "./worldWorkerProtocol";
import {fitFramebuffer, NO_SCREEN_UNITS, PIXELATED_IMAGE_RENDERING, pixelCanvasDisplayOptionsFromQuery} from "./framebufferFit";
import type {PixelCanvasDisplayOptions, ScreenUnitPx} from "./framebufferFit";

const VISIBLE = true;

export class PixelCanvasDisplay implements PixelWorldDisplay {
    protected readonly shell: CanvasDisplayShell<PixelFrame>;
    private readonly presenter: CanvasPixelPresenter<ImageData>;
    private screenUnit: ScreenUnitPx | undefined;

    public constructor(container: HTMLElement, private readonly options: PixelCanvasDisplayOptions = {}, visible: boolean = VISIBLE) {
        this.shell = new CanvasDisplayShell<PixelFrame>(container, frame => this.draw(frame), frame => this.presenter.skip(frame));
        this.shell.canvas.style.imageRendering = PIXELATED_IMAGE_RENDERING;
        this.presenter = new CanvasPixelPresenter<ImageData>({canvas: this.shell.canvas, context: this.shell.context2d()});
        this.shell.mount(this.fit, visible);
    }

    public get canvas(): HTMLCanvasElement {
        return this.shell.canvas;
    }

    public show(): void {
        this.shell.show();
    }

    public hide(): void {
        this.shell.hide();
    }

    public dispose(): void {
        this.shell.dispose();
    }

    public focus(): void {
        this.shell.focus();
    }

    public setCursor(cursor: string): void {
        this.shell.setCursor(cursor);
    }

    public surfaceSize(): PixelSurfaceSize {
        const {widthPx, heightPx} = this.presenter.size();
        return {kind: "pixels", widthPx, heightPx};
    }

    public onResize(listener: () => void): () => void {
        return this.presenter.onResize(listener);
    }

    public presentPixels(frame: PixelFrame, onPresented: () => void): void {
        this.shell.present(frame, onPresented);
    }

    public showStatus(text: string): void {
        this.shell.showStatus(text);
    }

    public hideStatus(): void {
        this.shell.hideStatus();
    }

    public showError(text: string): void {
        this.shell.showError(text);
    }

    // The screen unit comes from the last drawn frame, so before the first frame the area is 0x0 units.
    public cellArea(): CellArea {
        const canvas = this.shell.canvas;
        const bounds = canvas.getBoundingClientRect();
        const unit = this.screenUnit;
        return {
            left: bounds.left,
            top: bounds.top,
            width: bounds.width,
            height: bounds.height,
            columns: unit === undefined ? NO_SCREEN_UNITS : canvas.width / unit.x,
            rows: unit === undefined ? NO_SCREEN_UNITS : canvas.height / unit.y,
        };
    }

    private draw(frame: PixelFrame): void {
        this.screenUnit = {x: frame.pixelsPerScreenUnitX, y: frame.pixelsPerScreenUnitY};
        this.presenter.present(frame);
    }

    private readonly fit = (): void => {
        const fitted = fitFramebuffer(this.shell.containerBounds(), this.shell.devicePixelRatio(), this.options);
        this.presenter.resize(fitted.widthPx, fitted.heightPx);
        const style = this.shell.canvas.style;
        style.width = `${fitted.cssWidthPx}px`;
        style.height = `${fitted.cssHeightPx}px`;
    };
}

export function pixelCanvasDisplayFromQuery(container: HTMLElement, search: string, visible: boolean = VISIBLE, defaultPixelScale?: number): PixelCanvasDisplay {
    return new PixelCanvasDisplay(container, pixelCanvasDisplayOptionsFromQuery(search, defaultPixelScale), visible);
}

export function pixelCanvasDisplayScaledBy(pixelScale: number): (container: HTMLElement, search: string) => PixelCanvasDisplay {
    return (container, search) => pixelCanvasDisplayFromQuery(container, search, VISIBLE, pixelScale);
}
