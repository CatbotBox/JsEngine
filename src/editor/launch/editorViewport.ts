import type {InputEventSink} from "../../engine/input/inputEvent";
import {bitmapCanvasDisplayFromQuery} from "../../hosts/web/bitmapCanvasDisplay";
import {cellCanvasDisplayFromQuery} from "../../hosts/web/cellCanvasDisplay";
import type {CellArea} from "../../hosts/web/cellArea";
import {GpuCanvasDisplay} from "../../hosts/web/gpuCanvasDisplay";
import {pixelCanvasDisplayFromQuery} from "../../hosts/web/pixelCanvasDisplay";
import {pixelCanvasDisplayOptionsFromQuery} from "../../hosts/web/framebufferFit";
import type {GameTarget, SimulatedTarget} from "../project/editorSettings";
import {TerminalInputEncoder} from "./terminalInputEncoder";
import type {TerminalBytesSink} from "./terminalInputEncoder";
import {BitmapSessionDisplay, CellSessionDisplay, GpuSessionDisplay, PixelSessionDisplay} from "./sessionDisplays";
import type {
    EditorSessionDisplay,
    GpuSessionHost,
    SceneSessionDisplay,
    SessionDisplayEvents,
    SessionGpuCanvas,
    SharedBitmapDisplay,
    SharedCellDisplay,
    SharedPixelDisplay,
} from "./sessionDisplays";
import {ViewportShown} from "./viewportShown";

export const NO_CELL_AREA: CellArea = {left: 0, top: 0, width: 0, height: 0, columns: 0, rows: 0};

const TERMINAL_TARGET: SimulatedTarget = "terminal";
const VISIBLE = true;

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
