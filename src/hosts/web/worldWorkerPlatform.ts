import type {FileSource, FrameScheduler, Platform, PlatformSite} from "../../engine/platform/platform";
import type {CellPresenter} from "../../backends/cells/cellPresenter";
import {cellFrameBuffers, copyCellFrame} from "../../backends/cells/cellFrame";
import type {CellFrame} from "../../backends/cells/cellFrame";
import type {PixelPresenter} from "../../backends/pixels/pixelPresenter";
import {changedAreaFieldsOf, pixelFrameBuffers} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {InputEventSink} from "../../engine/input";
import type {HostCommandBatch} from "../../engine/hostCommands/hostCommandBatch";
import type {HostCommandReplyListener} from "../../engine/hostCommands/hostCommandReply";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {UiHost} from "../../engine/ui/node/uiHost";
import type {UiScreenRect} from "../../engine/ui/node/uiHost";
import type {CellSurfaceSize, InitMessage, PageToWorldMessage, PixelSurfaceSize, SurfaceSize, WorldToPageMessage} from "./worldWorkerProtocol";
import {isPageToWorldMessage} from "./worldWorkerProtocol";
import {GpuUnavailableError} from "./gpuUnavailableError";
import {browserWorkersIfIsolated} from "./browserWorkers";
import type {BrowserWorkerHost} from "./browserWorkers";
import {inflate} from "../../engine/assets/image/inflate";
import {PixelFrameBufferPool} from "./pixelFrameBufferPool";
import {timerFrameScheduler} from "../../engine/platform/timerFrameScheduler";
import {triggeredFrameScheduler} from "../../engine/platform/triggeredFrameScheduler";
import type {FrameTriggers} from "../../engine/platform/triggeredFrameScheduler";
import {runCreditsOf, UNLIMITED_RUN_CREDITS} from "../../engine/tasks/runOptions";
import {QuitHolds} from "../../engine/platform/quitHolds";
import {DISPLAY_CAPPED_PACING} from "../../engine/platform/framePacing";
import {displayFrameScheduler} from "./animationFrameScheduler";
import type {MaybeAnimationFrameHost} from "./animationFrameScheduler";
import {siteOpenedWith} from "./pageSite";

export interface WorldWorkerScope extends BrowserWorkerHost, MaybeAnimationFrameHost {
    postMessage(message: WorldToPageMessage, transfer?: ArrayBuffer[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    readonly navigator?: {readonly hardwareConcurrency?: number};
}

const MAX_FRAMES_IN_FLIGHT = 2;
export const RELOAD_HOLD_TIMEOUT_MS = 15_000;

const GPU_BACKEND: RenderBackendKind = "gpu";
const NO_SCREEN_UNIT = 0;
const PAGE_SENDS_CLIPBOARD_EVENTS = true;
const NO_QUERY = "";
const FIRST_COPY_ID = 0;

interface FrameScheduling {
    readonly scheduler: FrameScheduler;
    readonly triggersOrNone: FrameTriggers | undefined;
}

function frameSchedulingOf(scope: WorldWorkerScope, init: InitMessage, now: () => number): FrameScheduling {
    const runMode = init.runMode;
    if (runMode === undefined) {
        const canvasDrivesDisplayFrames = init.canvas !== undefined;
        return {scheduler: canvasDrivesDisplayFrames ? displayFrameScheduler(scope, now, DISPLAY_CAPPED_PACING) : timerFrameScheduler(now), triggersOrNone: undefined};
    }
    const ownClock = timerFrameScheduler(now), waitingTriggerLimit = runCreditsOf(runMode);
    if (waitingTriggerLimit === UNLIMITED_RUN_CREDITS) return {scheduler: ownClock, triggersOrNone: undefined};
    const triggered = triggeredFrameScheduler(now, ownClock, waitingTriggerLimit);
    return {scheduler: triggered, triggersOrNone: triggered};
}

function copiedScreenRect(rect: UiScreenRect): UiScreenRect {
    return {x: rect.x, y: rect.y, width: rect.width, height: rect.height};
}

function surfaceMismatch(surface: SurfaceSize, wanted: RenderBackendKind): Error {
    return new Error(`The page shows a ${surface.kind} surface, so this world cannot present ${wanted}: `
        + `a ${wanted} world needs the page opened with ?backend=${wanted}`);
}

function missingCanvas(): Error {
    return new Error(`The page sent no canvas, so this world cannot present ${GPU_BACKEND}: `
        + `a ${GPU_BACKEND} world needs the page opened with ?backend=${GPU_BACKEND}`);
}

export type GpuDeviceLossHandler = (message: string) => void;

export class PageConnection {
    public readonly platform: Platform;
    public readonly query: string;
    public readonly launchKeyOrNone: string | undefined;
    public readonly assetListVersionOrNone: string | undefined;

    private surface: SurfaceSize;
    private canvas: OffscreenCanvas | undefined;
    private readonly newGpuCanvasListeners: ((canvas: OffscreenCanvas) => void)[] = [];
    private shownScreenUnitX = NO_SCREEN_UNIT;
    private shownScreenUnitY = NO_SCREEN_UNIT;
    private cells: CellPresenter | undefined;
    private pixels: PixelPresenter | undefined;
    private inputSink: InputEventSink | undefined;
    private readonly resizeListeners = new Set<() => void>();
    private readonly exitCallbacks = new Set<() => void>();
    private readonly quitRequestCallbacks = new Set<() => void>();
    private readonly quitHolds = new QuitHolds();
    private readonly reloadHolds = new QuitHolds();
    private readonly dataAssetReloadListeners = new Set<(paths: readonly string[]) => void>();
    private readonly hostReplyListeners = new Set<HostCommandReplyListener>();
    private readonly unansweredCopies = new Map<number, (written: boolean) => void>();
    private nextCopyId = FIRST_COPY_ID;
    private framesInFlight = 0;
    private readyReported = false;
    private readonly returnedPixelBuffers = new PixelFrameBufferPool(MAX_FRAMES_IN_FLIGHT);
    private readonly triggersOrNone: FrameTriggers | undefined;
    private gpuDeviceLossHandler: GpuDeviceLossHandler = message => this.reportGpuDeviceLost(message);

    private constructor(private readonly scope: WorldWorkerScope, init: InitMessage, files: FileSource, site: PlatformSite | undefined) {
        this.surface = init.surface;
        this.canvas = init.canvas;
        this.query = init.query ?? NO_QUERY;
        this.launchKeyOrNone = init.launchKey;
        this.assetListVersionOrNone = init.assetListVersion;
        const requestedRasterWorkers = init.requestedRasterWorkers;
        const now = (): number => performance.now();
        const scheduling = frameSchedulingOf(scope, init, now);
        this.triggersOrNone = scheduling.triggersOrNone;
        this.platform = {
            files,
            inflate,
            workers: browserWorkersIfIsolated(scope),
            hardwareConcurrency: () => scope.navigator?.hardwareConcurrency ?? 1,
            requestedRasterWorkers: () => requestedRasterWorkers,
            now,
            frameScheduler: scheduling.scheduler,
            site: siteOpenedWith(site, this.query),
            onExit: callback => {
                const entry = () => callback();
                this.exitCallbacks.add(entry);
                return () => {
                    this.exitCallbacks.delete(entry);
                };
            },
            quit: () => this.quit(),
            onQuitRequested: callback => {
                const entry = () => callback();
                this.quitRequestCallbacks.add(entry);
                return () => {
                    this.quitRequestCallbacks.delete(entry);
                };
            },
            holdQuitUntil: settled => this.quitHolds.hold(settled),
            holdReloadUntil: settled => this.reloadHolds.hold(settled),
            reloadForUpdate: version => this.reloadForUpdate(version),
            answerQuitRequest: answer => this.scope.postMessage({type: "quitAnswer", answer}),
            confirmLeaving: confirmation => this.scope.postMessage({type: "leaveConfirmation", confirmation}),
        };
    }

    public static open(scope: WorldWorkerScope, files: FileSource, site?: PlatformSite): Promise<PageConnection> {
        return new Promise(resolve => {
            let connection: PageConnection | undefined;
            scope.addEventListener("message", event => {
                const message = event.data;
                if (!isPageToWorldMessage(message)) return;
                if (connection !== undefined) connection.receive(message);
                else if (message.type === "init") resolve(connection = new PageConnection(scope, message, files, site));
            });
        });
    }

    public cellPresenter(): CellPresenter {
        this.cellSurface();
        return this.cells ??= {
            size: () => {
                const {columns, rows} = this.cellSurface();
                return {columns, rows};
            },
            onResize: listener => this.watchResize(listener),
            safeArea: () => this.surface.safeArea,
            backlogged: () => this.backlogged(),
            start: () => {},
            stop: () => {},
            present: frame => this.postCellFrame(frame),
        };
    }

    public pixelPresenter(): PixelPresenter {
        this.pixelSurface();
        return this.pixels ??= {
            size: () => this.pixelSurface(),
            onResize: listener => this.watchResize(listener),
            safeArea: () => this.surface.safeArea,
            backlogged: () => this.backlogged(),
            start: () => {},
            stop: () => {},
            present: frame => this.postPixelFrame(frame),
        };
    }

    public renderBackend(): RenderBackendKind {
        return this.canvas === undefined ? this.surface.kind : GPU_BACKEND;
    }

    public gpuCanvas(): OffscreenCanvas {
        if (this.canvas === undefined) throw missingCanvas();
        return this.canvas;
    }

    public requestNewGpuCanvas(): Promise<OffscreenCanvas> {
        return new Promise(resolve => {
            this.newGpuCanvasListeners.push(resolve);
            this.scope.postMessage({type: "newGpuCanvas"});
        });
    }

    public showScreenUnit(pixelsPerScreenUnitX: number, pixelsPerScreenUnitY: number): void {
        if (pixelsPerScreenUnitX === this.shownScreenUnitX && pixelsPerScreenUnitY === this.shownScreenUnitY) return;
        this.shownScreenUnitX = pixelsPerScreenUnitX;
        this.shownScreenUnitY = pixelsPerScreenUnitY;
        this.scope.postMessage({type: "screenUnit", pixelsPerScreenUnitX, pixelsPerScreenUnitY});
    }

    public uiHost(): UiHost {
        return new UiHost({
            clipboard: {
                nativeEvents: PAGE_SENDS_CLIPBOARD_EVENTS,
                writeText: text => this.writeClipboard(text),
                setCopyText: text => this.scope.postMessage({type: "clipboardText", text}),
            },
            textInput: {
                setActive: state => this.scope.postMessage({type: "textInputState", caretRect: state === null ? null : copiedScreenRect(state.caretRect)}),
            },
            pointerShape: shape => this.scope.postMessage({type: "pointerShape", shape}),
        });
    }

    public connectInput(sink: InputEventSink): () => void {
        this.inputSink = sink;
        return () => {
            if (this.inputSink === sink) this.inputSink = undefined;
        };
    }

    public onReloadDataAssets(listener: (paths: readonly string[]) => void): () => void {
        const entry = (paths: readonly string[]) => listener(paths);
        this.dataAssetReloadListeners.add(entry);
        return () => {
            this.dataAssetReloadListeners.delete(entry);
        };
    }

    public onHostReply(listener: HostCommandReplyListener): () => void {
        const entry: HostCommandReplyListener = reply => listener(reply);
        this.hostReplyListeners.add(entry);
        return () => {
            this.hostReplyListeners.delete(entry);
        };
    }

    public postHostCommands(batch: HostCommandBatch): void {
        const records = batch.records.slice();
        const payloads = [...batch.payloads];
        this.scope.postMessage({type: "hostCommands", channels: [...batch.channels], records, payloads}, [records.buffer, ...payloads]);
    }

    public forgetQueryParameter(name: string): void {
        this.scope.postMessage({type: "forgetQueryParameter", name});
    }

    public reloadForUpdate(version: string): void {
        const reload = (): void => this.scope.postMessage({type: "reloadForUpdate", version});
        this.reloadHolds.quitAfterSettling(() => this.quitHolds.quitAfterSettling(reload), RELOAD_HOLD_TIMEOUT_MS);
    }

    public showStatus(text: string): void {
        this.scope.postMessage({type: "status", text});
    }

    public reportReady(): void {
        if (this.readyReported) return;
        this.readyReported = true;
        this.scope.postMessage({type: "ready"});
    }

    public quit(): void {
        this.quitHolds.quitAfterSettling(() => this.scope.postMessage({type: "quit"}));
    }

    public fail(error: unknown): void {
        if (error instanceof GpuUnavailableError) this.scope.postMessage({type: "gpuUnavailable", message: error.message});
        else this.scope.postMessage({type: "error", message: error instanceof Error ? error.message : String(error)});
    }

    public handleGpuDeviceLossesWith(handler: GpuDeviceLossHandler): void {
        this.gpuDeviceLossHandler = handler;
    }

    public gpuDeviceLost(message: string): void {
        this.gpuDeviceLossHandler(message);
    }

    public reportGpuDeviceLost(message: string): void {
        const report = (): void => this.scope.postMessage({type: "gpuDeviceLost", message});
        this.reloadHolds.quitAfterSettling(() => this.quitHolds.quitAfterSettling(report), RELOAD_HOLD_TIMEOUT_MS);
    }

    private writeClipboard(text: string): Promise<boolean> {
        return new Promise(resolve => {
            const copyId = this.nextCopyId++;
            this.unansweredCopies.set(copyId, resolve);
            this.scope.postMessage({type: "writeClipboard", text, copyId});
        });
    }

    private cellSurface(): CellSurfaceSize {
        const surface = this.surface;
        if (surface.kind !== "cells") throw surfaceMismatch(surface, "cells");
        return surface;
    }

    private pixelSurface(): PixelSurfaceSize {
        const surface = this.surface;
        if (surface.kind !== "pixels") throw surfaceMismatch(surface, "pixels");
        return surface;
    }

    private watchResize(listener: () => void): () => void {
        const entry = () => listener();
        this.resizeListeners.add(entry);
        return () => {
            this.resizeListeners.delete(entry);
        };
    }

    private backlogged(): boolean {
        return this.framesInFlight >= MAX_FRAMES_IN_FLIGHT;
    }

    private postCellFrame(frame: CellFrame): void {
        const copy = copyCellFrame(frame);
        this.framesInFlight++;
        this.scope.postMessage({type: "frame", frame: copy}, cellFrameBuffers(copy));
    }

    private postPixelFrame(frame: PixelFrame): void {
        const copy = {...this.returnedPixelBuffers.copy(frame), ...changedAreaFieldsOf(frame)};
        this.framesInFlight++;
        this.scope.postMessage({type: "pixelFrame", frame: copy}, pixelFrameBuffers(copy));
    }

    private receive(message: PageToWorldMessage): void {
        switch (message.type) {
            case "inputEvents": {
                const sink = this.inputSink;
                if (sink !== undefined) for (const event of message.events) sink.enqueue(event);
                break;
            }
            case "resize":
                // A page's surface kind never changes, so a resize of the other kind is ignored.
                if (message.surface.kind !== this.surface.kind) break;
                this.surface = message.surface;
                for (const listener of [...this.resizeListeners]) listener();
                break;
            case "presented":
                this.framesInFlight = Math.max(0, this.framesInFlight - 1);
                if (message.returnedBuffer !== undefined) this.returnedPixelBuffers.give(message.returnedBuffer);
                break;
            case "reloadDataAssets":
                for (const listener of [...this.dataAssetReloadListeners]) listener(message.paths);
                break;
            case "hostReply":
                for (const listener of [...this.hostReplyListeners]) listener(message.reply);
                break;
            case "clipboardWritten":
                this.unansweredCopies.get(message.copyId)?.(message.written);
                this.unansweredCopies.delete(message.copyId);
                break;
            case "gpuCanvas":
                this.canvas = message.canvas;
                for (const listener of this.newGpuCanvasListeners.splice(0)) listener(message.canvas);
                break;
            case "requestQuit":
                for (const callback of [...this.quitRequestCallbacks]) callback();
                break;
            case "exit": {
                const callbacks = [...this.exitCallbacks];
                this.exitCallbacks.clear();
                for (const callback of callbacks) callback();
                break;
            }
            case "trigger":
                this.triggersOrNone?.trigger();
                break;
            case "init":
                break;
        }
    }
}
