import type {CellFrame} from "../../backends/cells/cellFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {InputEventSink} from "../../engine/input/inputEvent";
import {bitmapCanvasDisplayFromQuery} from "../../hosts/web/bitmapCanvasDisplay";
import type {BitmapCanvasDisplay, BitmapWorldDisplay} from "../../hosts/web/bitmapCanvasDisplay";
import {discardBitmapFrame} from "../../hosts/web/bitmapFrame";
import type {BitmapFrame} from "../../hosts/web/bitmapFrame";
import {cellCanvasDisplayFromQuery} from "../../hosts/web/cellCanvasDisplay";
import type {CellCanvasDisplay} from "../../hosts/web/cellCanvasDisplay";
import type {CellArea} from "../../hosts/web/domInput";
import {GpuCanvasDisplay} from "../../hosts/web/gpuCanvasDisplay";
import {pixelCanvasDisplayFromQuery, pixelCanvasDisplayOptionsFromQuery} from "../../hosts/web/pixelCanvasDisplay";
import type {PixelCanvasDisplay} from "../../hosts/web/pixelCanvasDisplay";
import type {CellWorldDisplay, GpuWorldDisplay, PixelWorldDisplay} from "../../hosts/web/worldWorkerPage";
import type {CellSurfaceSize, PixelSurfaceSize} from "../../hosts/web/worldWorkerProtocol";
import type {GameTarget, SimulatedTarget} from "../project/editorSettings";
import {TerminalInputEncoder} from "./terminalInputEncoder";
import type {TerminalBytesSink} from "./terminalInputEncoder";

export const NO_CELL_AREA: CellArea = {left: 0, top: 0, width: 0, height: 0, columns: 0, rows: 0};

const NO_PIXELS = 0;

export const HIDDEN_PIXEL_SURFACE: PixelSurfaceSize = {kind: "pixels", widthPx: NO_PIXELS, heightPx: NO_PIXELS};

const TERMINAL_TARGET: SimulatedTarget = "terminal";
const VISIBLE = true;
const SHOWN = true;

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

export interface SessionInputPorts {
    readonly events: InputEventSink;
    readonly terminalBytes: TerminalBytesSink;
}

export interface EditorViewport<Display = EditorSessionDisplay> {
    readonly gameTarget: GameTarget;

    sessionDisplay(visible: boolean, events: SessionDisplayEvents): Display;

    sessionInput(ports: SessionInputPorts): InputEventSink;

    cellArea(): CellArea;

    showError(text: string): void;

    setShown(shown: boolean): void;

    dispose(): void;
}

export type SceneViewport = EditorViewport<SceneSessionDisplay>;

class ViewportShown {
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
        this.presentWhenVisible(() => this.display.presentPixels(frame, onPresented), onPresented);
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

export class PixelEditorViewport implements EditorViewport {
    private readonly shown = new ViewportShown();

    public constructor(private readonly display: SharedPixelDisplay, public readonly gameTarget: GameTarget) {
    }

    public sessionDisplay(visible: boolean, events: SessionDisplayEvents): PixelSessionDisplay {
        return new PixelSessionDisplay(this.display, visible, events, this.shown);
    }

    public setShown(shown: boolean): void {
        this.shown.set(shown);
    }

    public sessionInput(ports: SessionInputPorts): InputEventSink {
        return ports.events;
    }

    public cellArea(): CellArea {
        return this.display.cellArea();
    }

    public showError(text: string): void {
        this.display.showError(text);
    }

    public dispose(): void {
        this.display.dispose();
    }
}

export class CellEditorViewport implements EditorViewport {
    public constructor(private readonly display: SharedCellDisplay, public readonly gameTarget: GameTarget) {
    }

    public sessionDisplay(visible: boolean, events: SessionDisplayEvents): CellSessionDisplay {
        return new CellSessionDisplay(this.display, visible, events);
    }

    public sessionInput(ports: SessionInputPorts): InputEventSink {
        if (this.gameTarget.target !== TERMINAL_TARGET) return ports.events;
        return new TerminalInputEncoder(ports.terminalBytes, () => this.cellArea());
    }

    public cellArea(): CellArea {
        return this.display.cellArea();
    }

    public showError(text: string): void {
        this.display.showError(text);
    }

    public setShown(_shown: boolean): void {
    }

    public dispose(): void {
        this.display.dispose();
    }
}

export class BitmapEditorViewport implements SceneViewport {
    public constructor(private readonly display: SharedBitmapDisplay, public readonly gameTarget: GameTarget) {
    }

    public sessionDisplay(visible: boolean, events: SessionDisplayEvents): BitmapSessionDisplay {
        return new BitmapSessionDisplay(this.display, visible, events);
    }

    public sessionInput(ports: SessionInputPorts): InputEventSink {
        return ports.events;
    }

    public cellArea(): CellArea {
        return this.display.cellArea();
    }

    public showError(text: string): void {
        this.display.showError(text);
    }

    public setShown(_shown: boolean): void {
    }

    public dispose(): void {
        this.display.dispose();
    }
}

export type SessionGpuCanvas = Pick<GpuCanvasDisplay,
    "surfaceSize" | "onResize" | "transferCanvas" | "showScreenUnit" | "showStatus" | "hideStatus" | "showError" | "cellArea" | "show" | "hide" | "hasFocus" | "focus" | "dispose">;

interface GpuSessionHost {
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

export class GpuEditorViewport implements EditorViewport {
    private current: SessionGpuCanvas | undefined;
    private focusHandedOver = false;
    private readonly shown = new ViewportShown();

    private readonly host: GpuSessionHost = {
        shown: canvas => {
            this.current = canvas;
            if (this.focusHandedOver) canvas.focus();
            this.focusHandedOver = false;
        },
        hiding: canvas => {
            this.focusHandedOver = canvas.hasFocus();
        },
    };

    public constructor(private readonly createCanvas: (visible: boolean) => SessionGpuCanvas, public readonly gameTarget: GameTarget) {
    }

    public sessionDisplay(visible: boolean, events: SessionDisplayEvents): EditorSessionDisplay {
        const canvas = this.createCanvas(visible);
        if (visible) this.current = canvas;
        return new GpuSessionDisplay(canvas, visible, events, this.host, this.shown);
    }

    public sessionInput(ports: SessionInputPorts): InputEventSink {
        return ports.events;
    }

    public cellArea(): CellArea {
        return this.current?.cellArea() ?? NO_CELL_AREA;
    }

    public showError(text: string): void {
        const canvas = this.current ??= this.createCanvas(VISIBLE);
        canvas.showError(text);
    }

    public setShown(shown: boolean): void {
        this.shown.set(shown);
    }

    public dispose(): void {
        this.current?.dispose();
    }
}

export function editorViewportFor(gameTarget: GameTarget, container: HTMLElement, search: string, visible: boolean, pixelScale?: number): EditorViewport {
    switch (gameTarget.backend) {
        case "cells":
            return new CellEditorViewport(cellCanvasDisplayFromQuery(container, search, visible), gameTarget);
        case "pixels":
            return new PixelEditorViewport(pixelCanvasDisplayFromQuery(container, search, visible, pixelScale), gameTarget);
        case "gpu": {
            const options = pixelCanvasDisplayOptionsFromQuery(search, pixelScale);
            return new GpuEditorViewport(sessionVisible => new GpuCanvasDisplay(container, options, sessionVisible), gameTarget);
        }
    }
}

export function sceneViewportFor(gameTarget: GameTarget, container: HTMLElement, search: string, visible: boolean, pixelScale?: number): SceneViewport {
    switch (gameTarget.backend) {
        case "cells":
            return new CellEditorViewport(cellCanvasDisplayFromQuery(container, search, visible), gameTarget);
        case "pixels":
            return new PixelEditorViewport(pixelCanvasDisplayFromQuery(container, search, visible, pixelScale), gameTarget);
        case "gpu":
            return new BitmapEditorViewport(bitmapCanvasDisplayFromQuery(container, search, visible, pixelScale), gameTarget);
    }
}
