import {describe, expect, test} from "../../engine/testing/harness";
import {connectWorldWorker, displayBackendOf, STOPPED_STATUS, startingStatus, surfaceMismatchMessage} from "./worldWorkerPage";
import type {PageTransferable, PageUiHost, WorldWorker} from "./worldWorkerPage";
import type {CellWorldDisplay, GpuWorldDisplay, PixelWorldDisplay} from "./worldDisplay";
import {isPageToWorldMessage} from "./worldWorkerProtocol";
import type {CellSurfaceSize, PageToWorldMessage, PixelSurfaceSize, WorldToPageMessage} from "./worldWorkerProtocol";
import type {CellFrame} from "../../backends/cells/cellFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {
    FIRST_RED,
    frameWithText,
    JOIN_QUERY,
    LETTER_A,
    nextTask,
    NO_QUERY,
    PIXEL_SURFACE,
    pixelFrame,
    PIXELS_PER_SCREEN_UNIT_X,
    PIXELS_PER_SCREEN_UNIT_Y,
    TYPED_X,
    UP_PRESSED,
    UP_RELEASED,
} from "./worldWorkerTestFixtures";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";

const STATUS_HIDDEN = "(status hidden)";

class FakeDisplaySurface<Frame> {
    public readonly shown: string[] = [];
    public readonly frames: Frame[] = [];
    public readonly unpresented: (() => void)[] = [];
    public readonly resizeListeners = new Set<() => void>();

    public onResize(listener: () => void): () => void {
        this.resizeListeners.add(listener);
        return () => {
            this.resizeListeners.delete(listener);
        };
    }

    public showStatus(text: string): void {
        this.shown.push(text);
    }

    public hideStatus(): void {
        this.shown.push(STATUS_HIDDEN);
    }

    public showError(text: string): void {
        this.shown.push(`error: ${text}`);
    }

    public presentAll(): void {
        for (const callback of this.unpresented.splice(0)) callback();
    }

    protected record(frame: Frame, onPresented: () => void): void {
        this.frames.push(frame);
        this.unpresented.push(onPresented);
    }

    protected notifyResize(): void {
        for (const listener of [...this.resizeListeners]) listener();
    }
}

class FakeDisplay extends FakeDisplaySurface<CellFrame> implements CellWorldDisplay {
    public columnCount = 120;
    public rowCount = 40;

    public surfaceSize(): CellSurfaceSize {
        return {kind: "cells", columns: this.columnCount, rows: this.rowCount};
    }

    public presentCells(frame: CellFrame, onPresented: () => void): void {
        this.record(frame, onPresented);
    }

    public resize(columns: number, rows: number): void {
        this.columnCount = columns;
        this.rowCount = rows;
        this.notifyResize();
    }
}

class FakePixelDisplay extends FakeDisplaySurface<PixelFrame> implements PixelWorldDisplay {
    public widthPx = 320;
    public heightPx = 160;

    public surfaceSize(): PixelSurfaceSize {
        return {kind: "pixels", widthPx: this.widthPx, heightPx: this.heightPx};
    }

    public presentPixels(frame: PixelFrame, onPresented: () => void): void {
        this.record(frame, onPresented);
    }

    public resize(widthPx: number, heightPx: number): void {
        this.widthPx = widthPx;
        this.heightPx = heightPx;
        this.notifyResize();
    }
}

class FakeWorldWorker implements WorldWorker {
    public readonly posted: PageToWorldMessage[] = [];
    public readonly transfers: (readonly PageTransferable[])[] = [];
    public terminated = false;
    private readonly listeners = new Map<string, ((event: never) => void)[]>();

    public postMessage(message: PageToWorldMessage, transfer: PageTransferable[]): void {
        this.posted.push(message);
        this.transfers.push(transfer);
    }

    public addEventListener(type: "message" | "error", listener: (event: never) => void): void {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type)!.push(listener);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public emit(message: WorldToPageMessage): void {
        for (const listener of this.listeners.get("message") ?? []) listener({data: message} as never);
    }

    public crash(message: string): void {
        for (const listener of this.listeners.get("error") ?? []) listener({message} as never);
    }
}

class FakeGpuDisplay extends FakeDisplaySurface<never> implements GpuWorldDisplay {
    public readonly canvas = offscreenCanvas();
    public readonly screenUnits: [number, number][] = [];
    public transfers = 0;

    public surfaceSize(): PixelSurfaceSize {
        return PIXEL_SURFACE;
    }

    public transferCanvas(): OffscreenCanvas {
        this.transfers++;
        return this.canvas;
    }

    public showScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void {
        this.screenUnits.push([pixelsPerScreenUnitX, pixelsPerScreenUnitY]);
    }
}

describe("connectWorldWorker (the page's end)", () => {
    test("shows that it is starting, then sends init with the display's size, input events, resizes and pagehide", async () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        const page = connectWorldWorker(display, worker, {name: "the 3D demo", requestedRasterWorkers: 3, query: JOIN_QUERY});
        expect(display.shown).toEqual([startingStatus("the 3D demo")]);
        page.input.enqueue(UP_PRESSED);
        await nextTask();
        display.resize(90, 20);
        page.exit();
        expect(worker.posted).toEqual([
            {type: "init", surface: {kind: "cells", columns: 120, rows: 40}, requestedRasterWorkers: 3, query: JOIN_QUERY},
            {type: "inputEvents", events: [UP_PRESSED]},
            {type: "resize", surface: {kind: "cells", columns: 90, rows: 20}},
            {type: "exit"},
        ]);
    });

    test("a pixel display sends its framebuffer size in init and resize, and presents pixel frames with an ack each", () => {
        const display = new FakePixelDisplay();
        const worker = new FakeWorldWorker();
        connectWorldWorker(display, worker, {name: "the 2D demo", requestedRasterWorkers: 2, query: NO_QUERY});
        display.resize(640, 384);
        const first = pixelFrame(2, 1);
        const second = pixelFrame(2, 1, FIRST_RED + 1);
        worker.emit({type: "pixelFrame", frame: first});
        worker.emit({type: "pixelFrame", frame: second});
        worker.emit({type: "pixelFrame", frame: {...first, heightPx: 2}} as WorldToPageMessage);
        expect(display.frames).toEqual([first, second]);
        display.presentAll();
        expect(worker.posted).toEqual([
            {type: "init", surface: {kind: "pixels", widthPx: 320, heightPx: 160}, requestedRasterWorkers: 2, query: NO_QUERY},
            {type: "resize", surface: {kind: "pixels", widthPx: 640, heightPx: 384}},
            {type: "presented", returnedBuffer: first.rgba.buffer as ArrayBuffer},
            {type: "presented", returnedBuffer: second.rgba.buffer as ArrayBuffer},
        ]);
        expect(worker.transfers.slice(2)).toEqual([[first.rgba.buffer as ArrayBuffer], [second.rgba.buffer as ArrayBuffer]]);
        expect(worker.posted.every(isPageToWorldMessage)).toBe(true);
    });

    test("frames of the other backend are an error: the page says so and ends the worker", () => {
        const cells = new FakeDisplay();
        const cellsWorker = new FakeWorldWorker();
        connectWorldWorker(cells, cellsWorker, {name: "the 2D demo"});
        cellsWorker.emit({type: "pixelFrame", frame: pixelFrame(2, 1)});
        expect(cells.frames.length).toBe(0);
        expect(cells.shown[cells.shown.length - 1]).toBe(`error: ${surfaceMismatchMessage("the 2D demo", "pixels", "cells")}`);
        expect(cellsWorker.terminated).toBe(true);
        expect(cells.resizeListeners.size).toBe(0);

        const pixels = new FakePixelDisplay();
        const pixelsWorker = new FakeWorldWorker();
        connectWorldWorker(pixels, pixelsWorker, {name: "the 3D demo"});
        pixelsWorker.emit({type: "frame", frame: frameWithText(2, 1)});
        pixelsWorker.emit({type: "pixelFrame", frame: pixelFrame(2, 1)});
        expect(pixels.frames.length).toBe(0);
        expect(pixels.shown[pixels.shown.length - 1]).toBe("error: the 3D demo sent cells frames, but this page shows pixels");
        expect(pixelsWorker.terminated).toBe(true);
        expect(pixelsWorker.posted.filter(message => message.type === "presented").length).toBe(0);
    });

    test("input events of one task go out as one message when the task ends", async () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        const page = connectWorldWorker(display, worker, {name: "the demo"});
        page.input.enqueue(UP_PRESSED);
        page.input.enqueue(TYPED_X);
        expect(worker.posted.length).toBe(1);
        await nextTask();
        page.input.enqueue(UP_RELEASED);
        await nextTask();
        expect(worker.posted.slice(1)).toEqual([
            {type: "inputEvents", events: [UP_PRESSED, TYPED_X]},
            {type: "inputEvents", events: [UP_RELEASED]},
        ]);
        await nextTask();
        expect(worker.posted.length).toBe(3);
    });

    test("presents each frame and acknowledges it once the display has presented it", () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        connectWorldWorker(display, worker, {name: "the demo"});
        const first = frameWithText(3, 2);
        const second = frameWithText(3, 2, LETTER_A + 1);
        worker.emit({type: "frame", frame: first});
        worker.emit({type: "frame", frame: second});
        expect(display.frames).toEqual([first, second]);
        expect(worker.posted.filter(message => message.type === "presented").length).toBe(0);
        display.presentAll();
        expect(worker.posted.filter(message => message.type === "presented").length).toBe(2);
    });

    test("statuses from the world are shown, and malformed frames are ignored", () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        connectWorldWorker(display, worker, {name: "the demo"});
        worker.emit({type: "status", text: "Loading assets: 3/9 files, 1.0/4.0 MB"});
        worker.emit({type: "frame", frame: {...frameWithText(2, 2), width: 3}} as WorldToPageMessage);
        expect(display.shown.slice(1)).toEqual(["Loading assets: 3/9 files, 1.0/4.0 MB"]);
        expect(display.frames.length).toBe(0);
    });

    test("quit: says it stopped, stops forwarding and terminates the worker", async () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        const page = connectWorldWorker(display, worker, {name: "the demo"});
        worker.emit({type: "frame", frame: frameWithText(2, 1)});
        worker.emit({type: "quit"});
        expect(worker.terminated).toBe(true);
        expect(display.shown[display.shown.length - 1]).toBe(STOPPED_STATUS);
        expect(display.resizeListeners.size).toBe(0);

        const sent = worker.posted.length;
        display.presentAll();
        page.exit();
        page.input.enqueue(UP_PRESSED);
        await nextTask();
        worker.emit({type: "frame", frame: frameWithText(2, 1)});
        worker.emit({type: "status", text: "late"});
        expect(worker.posted.length).toBe(sent);
        expect(display.frames.length).toBe(1);
        expect(display.shown[display.shown.length - 1]).toBe(STOPPED_STATUS);
    });

    test("data asset reloads are posted while the worker runs; an empty list posts nothing and a closed page cannot deliver", () => {
        const worker = new FakeWorldWorker();
        const page = connectWorldWorker(new FakeDisplay(), worker, {name: "the demo"});
        expect(page.reloadDataAssets(["assets/config.asset.json"])).toBe(true);
        expect(page.reloadDataAssets([])).toBe(true);
        worker.emit({type: "error", message: "bad tuning"});
        expect(page.reloadDataAssets(["assets/config.asset.json"])).toBe(false);
        expect(worker.posted.filter(message => message.type === "reloadDataAssets")).toEqual([{type: "reloadDataAssets", paths: ["assets/config.asset.json"]}]);
    });

    test("copy text, the text input state and pointer shapes reach the page's UI host; ending the worker resets all three", () => {
        const calls: string[] = [];
        const uiHost: PageUiHost = {
            setCopyText: text => calls.push(`copy "${text}"`),
            setTextInput: caretRect => calls.push(caretRect === null ? "text input off" : `text input at ${caretRect.x},${caretRect.y}`),
            setPointerShape: shape => calls.push(`shape ${shape}`),
        };
        const worker = new FakeWorldWorker();
        connectWorldWorker(new FakeDisplay(), worker, {name: "the demo", uiHost});
        worker.emit({type: "clipboardText", text: "sel"});
        worker.emit({type: "textInputState", caretRect: {x: 4, y: 2, width: 1, height: 1}});
        worker.emit({type: "pointerShape", shape: "pointer"});
        worker.emit({type: "pointerShape", shape: "nope"} as unknown as WorldToPageMessage);
        worker.emit({type: "quit"});
        expect(calls).toEqual(["copy \"sel\"", "text input at 4,2", "shape pointer", "text input off", "copy \"\"", "shape default"]);
    });

    test("quit runs onQuit once, after the stopped status; an error does not", () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        const shownAtQuit: string[] = [];
        connectWorldWorker(display, worker, {name: "the demo", onQuit: () => shownAtQuit.push(display.shown[display.shown.length - 1])});
        worker.emit({type: "quit"});
        worker.emit({type: "quit"});
        expect(shownAtQuit).toEqual([STOPPED_STATUS]);

        const failing = new FakeWorldWorker();
        let quits = 0;
        connectWorldWorker(new FakeDisplay(), failing, {name: "the demo", onQuit: () => quits++});
        failing.emit({type: "error", message: "kaboom"});
        expect(quits).toBe(0);
    });

    test("quit answers and leave confirmations from the world reach their listeners until the page closes; malformed ones are ignored", () => {
        const worker = new FakeWorldWorker();
        const page = connectWorldWorker(new FakeDisplay(), worker, {name: "the demo"});
        const heard: string[] = [];
        page.onQuitAnswer(answer => heard.push(`answer ${answer}`));
        page.onLeaveConfirmation(confirmation => heard.push(`leaving ${confirmation}`));
        worker.emit({type: "quitAnswer", answer: "asking"});
        worker.emit({type: "leaveConfirmation", confirmation: "confirm"});
        worker.emit({type: "quitAnswer", answer: "maybe"} as unknown as WorldToPageMessage);
        worker.emit({type: "leaveConfirmation", confirmation: "sometimes"} as unknown as WorldToPageMessage);
        worker.emit({type: "quit"});
        worker.emit({type: "quitAnswer", answer: "declined"});
        expect(heard).toEqual(["answer asking", "leaving confirm"]);
    });

    test("ready hides the starting status and runs onReady without waiting for a frame; frames do not, and a closed page ignores it", () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        let readies = 0;
        connectWorldWorker(display, worker, {name: "the demo", onReady: () => readies++});
        worker.emit({type: "ready"});
        expect([readies, display.frames.length]).toEqual([1, 0]);
        expect(display.shown).toEqual([startingStatus("the demo"), STATUS_HIDDEN]);
        worker.emit({type: "frame", frame: frameWithText(2, 1)});
        expect([readies, display.frames.length]).toEqual([1, 1]);
        worker.emit({type: "quit"});
        worker.emit({type: "ready"});
        expect(readies).toBe(1);

        const gamePage = new FakeWorldWorker();
        connectWorldWorker(new FakeDisplay(), gamePage, {name: "the demo"});
        gamePage.emit({type: "ready"});
        expect(gamePage.terminated).toBe(false);
    });

    test("a startup failure is shown as an error and ends the worker; an uncaught error is shown", () => {
        const display = new FakeDisplay();
        const worker = new FakeWorldWorker();
        connectWorldWorker(display, worker, {name: "the 3D demo"});
        worker.crash("kaboom");
        expect(display.shown[1]).toBe("error: Error in the 3D demo: kaboom");
        expect(worker.terminated).toBe(false);
        worker.emit({type: "error", message: "manifest missing"});
        expect(display.shown[2]).toBe("error: Could not start the 3D demo: manifest missing");
        expect(worker.terminated).toBe(true);
    });
});

describe("the gpu backend's plumbing", () => {
    test("a gpu display transfers its canvas in init, receives screen units, and is shown as gpu in mismatch errors", () => {
        const display = new FakeGpuDisplay();
        const worker = new FakeWorldWorker();
        connectWorldWorker(display, worker, {name: "the 3D demo (WebGPU)", requestedRasterWorkers: 2, query: NO_QUERY});
        expect(display.transfers).toBe(1);
        expect(worker.posted[0]).toEqual({type: "init", surface: PIXEL_SURFACE, requestedRasterWorkers: 2, query: NO_QUERY, canvas: display.canvas});
        expect(worker.transfers[0]).toEqual([display.canvas]);
        expect(withOffscreenCanvasGlobal(() => isPageToWorldMessage(worker.posted[0]))).toBe(true);
        expect(displayBackendOf(display)).toBe("gpu");

        worker.emit({type: "screenUnit", pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y});
        expect(display.screenUnits).toEqual([[PIXELS_PER_SCREEN_UNIT_X, PIXELS_PER_SCREEN_UNIT_Y]]);
        worker.emit({type: "pixelFrame", frame: pixelFrame(2, 1)});
        expect(display.shown[display.shown.length - 1]).toBe(`error: ${surfaceMismatchMessage("the 3D demo (WebGPU)", "pixels", "gpu")}`);
        expect(worker.terminated).toBe(true);
    });

    test("screen units sent to a pixel page are a mismatch, and pixel displays transfer nothing in init", () => {
        const pixels = new FakePixelDisplay();
        const worker = new FakeWorldWorker();
        connectWorldWorker(pixels, worker, {name: "the 3D demo"});
        expect(worker.transfers[0]).toEqual([]);
        expect("canvas" in worker.posted[0]).toBe(false);
        worker.emit({type: "screenUnit", pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y});
        expect(pixels.shown[pixels.shown.length - 1]).toBe(`error: ${surfaceMismatchMessage("the 3D demo", "gpu", "pixels")}`);
        expect(worker.terminated).toBe(true);
    });
});
