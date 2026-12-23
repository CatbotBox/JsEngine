import type {CellFrame} from "../../../backends/cells/cellFrame";
import type {PixelFrame} from "../../../backends/pixels/pixelFrame";
import {offscreenCanvas} from "../offscreenCanvasTestFixtures";
import type {CellWorldDisplay, GpuWorldDisplay, PixelWorldDisplay, WorldDisplay} from "../worldDisplay";
import {connectWorldWorker} from "../worldWorkerPage";
import type {PageTransferable, WorldWorker, WorldWorkerPage, WorldWorkerPageOptions} from "../worldWorkerPage";
import type {CellSurfaceSize, PageToWorldMessage, PixelSurfaceSize, SurfaceSize} from "../worldWorkerProtocol";
import {CELL_SURFACE, PIXEL_SURFACE} from "../worldWorkerTestFixtures";
import {FakeDomTarget} from "./fakeDomTarget";

export const STATUS_HIDDEN = "(status hidden)";
export const PAGE_NAME = "the demo";

export class FakeWorldWorker extends FakeDomTarget implements WorldWorker {
    public readonly posted: PageToWorldMessage[] = [];
    public readonly transfers: (readonly PageTransferable[])[] = [];
    public terminated = false;

    public postMessage(message: PageToWorldMessage, transfer: PageTransferable[]): void {
        this.posted.push(message);
        this.transfers.push(transfer);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public postedOf<Type extends PageToWorldMessage["type"]>(type: Type): Extract<PageToWorldMessage, {readonly type: Type}>[] {
        return this.posted.filter((message): message is Extract<PageToWorldMessage, {readonly type: Type}> => message.type === type);
    }

    public emit(message: unknown): void {
        this.dispatch("message", {data: message});
    }
}

class FakeDisplay<Surface extends SurfaceSize, Frame> {
    public readonly shown: string[] = [];
    public readonly frames: Frame[] = [];
    public readonly resizeListeners = new Set<() => void>();
    private readonly unpresented: (() => void)[] = [];

    public constructor(private surface: Surface) {
    }

    public surfaceSize(): Surface {
        return this.surface;
    }

    public resize(surface: Surface): void {
        this.surface = surface;
        for (const listener of [...this.resizeListeners]) listener();
    }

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
}

export class FakeCellDisplay extends FakeDisplay<CellSurfaceSize, CellFrame> implements CellWorldDisplay {
    public constructor() {
        super(CELL_SURFACE);
    }

    public presentCells(frame: CellFrame, onPresented: () => void): void {
        this.record(frame, onPresented);
    }
}

export class FakePixelDisplay extends FakeDisplay<PixelSurfaceSize, PixelFrame> implements PixelWorldDisplay {
    public constructor() {
        super(PIXEL_SURFACE);
    }

    public presentPixels(frame: PixelFrame, onPresented: () => void): void {
        this.record(frame, onPresented);
    }
}

export class FakeGpuDisplay extends FakeDisplay<PixelSurfaceSize, never> implements GpuWorldDisplay {
    public canvas = offscreenCanvas();
    public readonly screenUnits: [number, number][] = [];

    public constructor() {
        super(PIXEL_SURFACE);
    }

    public transferCanvas(): OffscreenCanvas {
        return this.canvas;
    }

    public transferNewCanvas(): OffscreenCanvas {
        return this.canvas = offscreenCanvas();
    }

    public showScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void {
        this.screenUnits.push([pixelsPerScreenUnitX, pixelsPerScreenUnitY]);
    }
}

export interface ConnectedPage<Display extends WorldDisplay> {
    readonly display: Display;
    readonly worker: FakeWorldWorker;
    readonly page: WorldWorkerPage;
}

export function connectedPage(options?: Partial<WorldWorkerPageOptions>): ConnectedPage<FakeCellDisplay>;
export function connectedPage<Display extends WorldDisplay>(options: Partial<WorldWorkerPageOptions>, display: Display): ConnectedPage<Display>;
export function connectedPage(options: Partial<WorldWorkerPageOptions> = {}, display: WorldDisplay = new FakeCellDisplay()): ConnectedPage<WorldDisplay> {
    const worker = new FakeWorldWorker();
    return {display, worker, page: connectWorldWorker(display, worker, {name: PAGE_NAME, ...options})};
}
