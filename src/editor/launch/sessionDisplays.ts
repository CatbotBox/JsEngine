import type {CellFrame} from "../../backends/cells/cellFrame";
import {wholePixelFrameOf} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {BitmapCanvasDisplay, BitmapWorldDisplay} from "../../hosts/web/bitmapCanvasDisplay";
import {discardBitmapFrame} from "../../hosts/web/bitmapFrame";
import type {BitmapFrame} from "../../hosts/web/bitmapFrame";
import type {CellCanvasDisplay} from "../../hosts/web/cellCanvasDisplay";
import type {CellArea} from "../../hosts/web/cellArea";
import type {GpuCanvasDisplay} from "../../hosts/web/gpuCanvasDisplay";
import type {PixelCanvasDisplay} from "../../hosts/web/pixelCanvasDisplay";
import type {CellWorldDisplay, GpuWorldDisplay, PixelWorldDisplay} from "../../hosts/web/worldDisplay";
import type {CellSurfaceSize, PixelSurfaceSize} from "../../hosts/web/worldWorkerProtocol";
import type {ViewportShown} from "./viewportShown";

export interface SessionDisplayEvents {
    failed(text: string): void;
}

export interface SessionDisplayControls {
    show(): void;
    hide(): void;
    dispose(): void;
}

export type EditorSessionDisplay = (CellWorldDisplay | PixelWorldDisplay | GpuWorldDisplay) & SessionDisplayControls;

export type SceneSessionDisplay = (CellWorldDisplay | PixelWorldDisplay | BitmapWorldDisplay) & SessionDisplayControls;

interface SharedDisplay<Surface> {
    surfaceSize(): Surface;
    onResize(listener: () => void): () => void;
    showStatus(text: string): void;
    hideStatus(): void;
    showError(text: string): void;
    cellArea(): CellArea;
    show(): void;
    dispose(): void;
}

export type SharedPixelDisplay = Pick<PixelCanvasDisplay, "surfaceSize" | "onResize" | "presentPixels" | "showStatus" | "hideStatus" | "showError" | "cellArea" | "show" | "dispose">;
export type SharedCellDisplay = Pick<CellCanvasDisplay, "surfaceSize" | "onResize" | "presentCells" | "showStatus" | "hideStatus" | "showError" | "cellArea" | "show" | "dispose">;
export type SharedBitmapDisplay = Pick<BitmapCanvasDisplay, "surfaceSize" | "onResize" | "presentBitmap" | "showStatus" | "hideStatus" | "showError" | "cellArea" | "show" | "dispose">;

abstract class SharedSessionDisplay<Surface> implements SessionDisplayControls {
    protected constructor(private readonly shared: SharedDisplay<Surface>, private visible: boolean, private readonly events: SessionDisplayEvents) {
    }

    public show(): void {
        this.visible = true;
        this.shared.show();
    }

    public hide(): void {
        this.visible = false;
    }

    public dispose(): void {
    }

    public surfaceSize(): Surface {
        return this.shared.surfaceSize();
    }

    public onResize(listener: () => void): () => void {
        return this.shared.onResize(listener);
    }

    public showStatus(text: string): void {
        if (this.visible) this.shared.showStatus(text);
    }

    public hideStatus(): void {
        if (this.visible) this.shared.hideStatus();
    }

    public showError(text: string): void {
        if (this.visible) this.shared.showError(text);
        this.events.failed(text);
    }

    protected presentWhenVisible(draw: () => void, onPresented: () => void): void {
        if (this.visible) draw();
        else onPresented();
    }
}

export class PixelSessionDisplay extends SharedSessionDisplay<PixelSurfaceSize> implements PixelWorldDisplay {
    public constructor(private readonly display: SharedPixelDisplay, visible: boolean, events: SessionDisplayEvents, private readonly shown: ViewportShown) {
        super(display, visible, events);
    }

    public override surfaceSize(): PixelSurfaceSize {
        return this.shown.surfaceOf(() => this.display.surfaceSize());
    }

    public override onResize(listener: () => void): () => void {
        return this.shown.onResize(resized => this.display.onResize(resized), listener);
    }

    public presentPixels(frame: PixelFrame, onPresented: () => void): void {
        this.presentWhenVisible(() => this.display.presentPixels(wholePixelFrameOf(frame), onPresented), onPresented);
    }
}

export class CellSessionDisplay extends SharedSessionDisplay<CellSurfaceSize> implements CellWorldDisplay {
    public constructor(private readonly display: SharedCellDisplay, visible: boolean, events: SessionDisplayEvents) {
        super(display, visible, events);
    }

    public presentCells(frame: CellFrame, onPresented: () => void): void {
        this.presentWhenVisible(() => this.display.presentCells(frame, onPresented), onPresented);
    }
}

export class BitmapSessionDisplay extends SharedSessionDisplay<PixelSurfaceSize> implements BitmapWorldDisplay {
    public constructor(private readonly display: SharedBitmapDisplay, visible: boolean, events: SessionDisplayEvents) {
        super(display, visible, events);
    }

    public presentBitmap(frame: BitmapFrame, onPresented: () => void): void {
        this.presentWhenVisible(() => this.display.presentBitmap(frame, onPresented), () => {
            discardBitmapFrame(frame);
            onPresented();
        });
    }
}

export type SessionGpuCanvas = Pick<GpuCanvasDisplay,
    "surfaceSize" | "onResize" | "transferCanvas" | "transferNewCanvas" | "showScreenUnit" | "showStatus" | "hideStatus" | "showError" | "cellArea" | "show" | "hide" | "hasFocus" | "focus" | "dispose">;

export interface GpuSessionHost {
    shown(canvas: SessionGpuCanvas): void;
    hiding(canvas: SessionGpuCanvas): void;
}

export class GpuSessionDisplay implements GpuWorldDisplay, SessionDisplayControls {
    public constructor(
        private readonly canvas: SessionGpuCanvas,
        private visible: boolean,
        private readonly events: SessionDisplayEvents,
        private readonly host: GpuSessionHost,
        private readonly shown: ViewportShown,
    ) {
    }

    public show(): void {
        this.visible = true;
        this.canvas.show();
        this.host.shown(this.canvas);
    }

    public hide(): void {
        this.host.hiding(this.canvas);
        this.visible = false;
        this.canvas.hide();
    }

    public dispose(): void {
        this.canvas.dispose();
    }

    public surfaceSize(): PixelSurfaceSize {
        return this.shown.surfaceOf(() => this.canvas.surfaceSize());
    }

    public onResize(listener: () => void): () => void {
        return this.shown.onResize(resized => this.canvas.onResize(resized), listener);
    }

    public transferCanvas(): OffscreenCanvas {
        return this.canvas.transferCanvas();
    }

    public transferNewCanvas(): OffscreenCanvas {
        return this.canvas.transferNewCanvas();
    }

    public showScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void {
        this.canvas.showScreenUnit(pixelsPerScreenUnitX, pixelsPerScreenUnitY);
    }

    public showStatus(text: string): void {
        if (this.visible) this.canvas.showStatus(text);
    }

    public hideStatus(): void {
        if (this.visible) this.canvas.hideStatus();
    }

    public showError(text: string): void {
        if (this.visible) this.canvas.showError(text);
        this.events.failed(text);
    }
}
