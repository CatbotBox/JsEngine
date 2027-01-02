import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {HostCommandReply} from "../../engine/hostCommands/hostCommandReply";
import type {InputEvent, InputEventSink} from "../../engine/input/inputEvent";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {UiScreenRect} from "../../engine/ui/node/uiHost";
import {DEFAULT_POINTER_SHAPE} from "../../engine/ui/input/uiPointerShape";
import type {UiPointerShape} from "../../engine/ui/input/uiPointerShape";
import type {LeaveConfirmation, QuitRequestAnswer} from "../../engine/platform/platform";
import {GAME_NOT_LOADED_TEXT} from "./fileVersions";
import {SlowStartNotice} from "./slowStartNotice";
import type {HostCommandsMessage, PageToWorldMessage, WriteClipboardMessage} from "./worldWorkerProtocol";
import {isWorldToPageMessage} from "./worldWorkerProtocol";
import type {GpuWorldDisplay, WorldDisplay} from "./worldDisplay";

export type PageTransferable = ArrayBuffer | OffscreenCanvas;

export interface WorldWorker {
    postMessage(message: PageToWorldMessage, transfer: PageTransferable[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    addEventListener(type: "error", listener: (event: {readonly message?: string}) => void): void;
    terminate(): void;
}

export interface PageUiHost {
    setCopyText(text: string): void;
    writeClipboardText(text: string): Promise<boolean>;
    setTextInput(caretRect: UiScreenRect | null): void;
    setPointerShape(shape: UiPointerShape): void;
}

export interface WorldWorkerPageOptions {
    readonly name: string;
    readonly requestedRasterWorkers?: number;
    readonly query?: string;
    readonly launchKeyOrNone?: string;
    readonly assetListVersionOrNone?: string;
    readonly onReady?: () => void;
    readonly onFramesSettled?: () => void;
    readonly onQuit?: () => void;
    readonly onForgetQueryParameter?: (name: string) => void;
    readonly onReloadForUpdate?: (version: string) => void;
    readonly onGpuDeviceLost?: (message: string) => void;
    readonly onGpuStartupFailure?: (message: string) => void;
    readonly uiHost?: PageUiHost;
}

export interface WorldWorkerPage {
    readonly input: InputEventSink;
    exit(): void;
    stop(): void;
    requestQuit(): boolean;
    reloadDataAssets(paths: readonly string[]): boolean;
    onHostCommands(listener: (message: HostCommandsMessage) => void): () => void;
    replyToHostCommands(reply: HostCommandReply): void;
    onQuitAnswer(listener: (answer: QuitRequestAnswer) => void): () => void;
    onLeaveConfirmation(listener: (confirmation: LeaveConfirmation) => void): () => void;
    onClose(listener: () => void): () => void;
}

export const STOPPED_STATUS = "Stopped. Reload the page to restart.";

const GPU_BACKEND: RenderBackendKind = "gpu";
const NO_COPY_TEXT = "";
const UNEXPLAINED_WORKER_PROBLEM = "the world worker failed";
const NOT_WRITTEN = false;

export const SETTLED_FRAME_COUNT = 10;
export const NO_NEW_FRAME_WAIT_MS = 1000;

export function startingStatus(name: string): string {
    return `Starting ${name}...`;
}

export function surfaceMismatchMessage(name: string, sent: RenderBackendKind, shown: RenderBackendKind): string {
    return `${name} sent ${sent} frames, but this page shows ${shown}`;
}

function isGpuDisplay(display: WorldDisplay): display is GpuWorldDisplay {
    return "transferCanvas" in display;
}

export function displayBackendOf(display: WorldDisplay): RenderBackendKind {
    return isGpuDisplay(display) ? GPU_BACKEND : display.surfaceSize().kind;
}

export function connectWorldWorker(display: WorldDisplay, worker: WorldWorker, options: WorldWorkerPageOptions): WorldWorkerPage {
    let stopWatchingResize: (() => void) | undefined;
    let closed = false;
    let started = false;
    let heardFromWorker = false;
    const slowStart = new SlowStartNotice(text => display.showStatus(text));
    const showStatus = (text: string): void => {
        display.showStatus(text);
        slowStart.statusShown(text);
    };
    let framesSettled = false;
    let shownFrames = 0;
    let newFrameWait: ReturnType<typeof setTimeout> | undefined;
    const hostCommandListeners = new Set<(message: HostCommandsMessage) => void>();
    const quitAnswerListeners = new Set<(answer: QuitRequestAnswer) => void>();
    const leaveConfirmationListeners = new Set<(confirmation: LeaveConfirmation) => void>();
    const closeListeners = new Set<() => void>();
    const post = (message: PageToWorldMessage, transfer: PageTransferable[] = []): void => {
        if (!closed) worker.postMessage(message, transfer);
    };
    const pendingInput: InputEvent[] = [];
    const flushInput = (): void => {
        if (pendingInput.length > 0) post({type: "inputEvents", events: pendingInput.splice(0)});
    };
    const input: InputEventSink = {
        enqueue(event: InputEvent): void {
            if (closed) return;
            pendingInput.push(event);
            if (pendingInput.length === 1) queueMicrotask(flushInput);
        },
    };
    const close = (): void => {
        if (closed) return;
        closed = true;
        clearTimeout(newFrameWait);
        slowStart.end();
        pendingInput.length = 0;
        stopWatchingResize?.();
        stopWatchingResize = undefined;
        worker.terminate();
        options.uiHost?.setTextInput(null);
        options.uiHost?.setCopyText(NO_COPY_TEXT);
        options.uiHost?.setPointerShape(DEFAULT_POINTER_SHAPE);
        hostCommandListeners.clear();
        quitAnswerListeners.clear();
        leaveConfirmationListeners.clear();
        const listeners = [...closeListeners];
        closeListeners.clear();
        for (const listener of listeners) listener();
    };
    const subscribe = <Listener>(listeners: Set<Listener>, listener: Listener): () => void => {
        if (closed) return () => {};
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    };
    const reportFramesSettled = (): void => {
        clearTimeout(newFrameWait);
        if (framesSettled || closed) return;
        framesSettled = true;
        options.onFramesSettled?.();
    };
    const countShownFrame = (): void => {
        if (framesSettled) return;
        clearTimeout(newFrameWait);
        shownFrames++;
        if (shownFrames >= SETTLED_FRAME_COUNT) reportFramesSettled();
        else newFrameWait = setTimeout(reportFramesSettled, NO_NEW_FRAME_WAIT_MS);
    };
    const acknowledge = (): void => {
        countShownFrame();
        post({type: "presented"});
    };
    const acknowledgeReturningBufferOf = (frame: PixelFrame) => (): void => {
        countShownFrame();
        const returnedBuffer = frame.rgba.buffer as ArrayBuffer;
        post({type: "presented", returnedBuffer}, [returnedBuffer]);
    };
    const writeClipboard = async ({text, copyId}: WriteClipboardMessage): Promise<void> => {
        const written = await options.uiHost?.writeClipboardText(text) ?? NOT_WRITTEN;
        post({type: "clipboardWritten", copyId, written});
    };
    const failOnMismatch = (sent: RenderBackendKind): void => {
        close();
        display.showError(surfaceMismatchMessage(options.name, sent, displayBackendOf(display)));
    };
    const failToStart = (message: string): void => {
        close();
        display.showError(`Could not start ${options.name}: ${message}`);
    };
    const gpuStartupFailed = (message: string): void => {
        if (options.onGpuStartupFailure === undefined) {
            failToStart(message);
        } else {
            close();
            options.onGpuStartupFailure(message);
        }
    };
    const gpuDeviceLost = (message: string): void => {
        if (!started && options.onGpuStartupFailure !== undefined) gpuStartupFailed(message);
        else if (options.onGpuDeviceLost === undefined) failToStart(message);
        else options.onGpuDeviceLost(message);
    };

    worker.addEventListener("message", event => {
        const message = event.data;
        if (closed || !isWorldToPageMessage(message)) return;
        heardFromWorker = true;
        switch (message.type) {
            case "frame":
                slowStart.end();
                if ("presentCells" in display) display.presentCells(message.frame, acknowledge);
                else failOnMismatch("cells");
                break;
            case "pixelFrame":
                slowStart.end();
                if ("presentPixels" in display) display.presentPixels(message.frame, acknowledgeReturningBufferOf(message.frame));
                else failOnMismatch("pixels");
                break;
            case "status":
                showStatus(message.text);
                break;
            case "screenUnit":
                slowStart.end();
                if (isGpuDisplay(display)) display.showScreenUnit(message.pixelsPerScreenUnitX, message.pixelsPerScreenUnitY);
                else failOnMismatch(GPU_BACKEND);
                break;
            case "clipboardText":
                options.uiHost?.setCopyText(message.text);
                break;
            case "forgetQueryParameter":
                options.onForgetQueryParameter?.(message.name);
                break;
            case "reloadForUpdate":
                options.onReloadForUpdate?.(message.version);
                break;
            case "writeClipboard":
                void writeClipboard(message);
                break;
            case "textInputState":
                options.uiHost?.setTextInput(message.caretRect);
                break;
            case "pointerShape":
                options.uiHost?.setPointerShape(message.shape);
                break;
            case "hostCommands":
                for (const listener of hostCommandListeners) listener(message);
                break;
            case "quitAnswer":
                for (const listener of [...quitAnswerListeners]) listener(message.answer);
                break;
            case "leaveConfirmation":
                for (const listener of [...leaveConfirmationListeners]) listener(message.confirmation);
                break;
            case "ready":
                started = true;
                slowStart.end();
                display.hideStatus();
                options.onReady?.();
                reportFramesSettled();
                break;
            case "quit":
                close();
                display.showStatus(STOPPED_STATUS);
                options.onQuit?.();
                break;
            case "error":
                failToStart(message.message);
                break;
            case "newGpuCanvas":
                if (isGpuDisplay(display)) {
                    const canvas = display.transferNewCanvas();
                    post({type: "gpuCanvas", canvas}, [canvas]);
                } else {
                    failOnMismatch(GPU_BACKEND);
                }
                break;
            case "gpuDeviceLost":
                gpuDeviceLost(message.message);
                break;
            case "gpuUnavailable":
                gpuStartupFailed(message.message);
                break;
        }
    });
    worker.addEventListener("error", event => {
        if (closed) return;
        slowStart.end();
        const problemOrNone = event.message || undefined, scriptNotLoaded = problemOrNone === undefined && !heardFromWorker;
        display.showError(scriptNotLoaded ? GAME_NOT_LOADED_TEXT : `Error in ${options.name}: ${problemOrNone ?? UNEXPLAINED_WORKER_PROBLEM}`);
    });

    showStatus(startingStatus(options.name));
    const launchKey = options.launchKeyOrNone, assetListVersion = options.assetListVersionOrNone;
    const init = {
        type: "init",
        surface: display.surfaceSize(),
        requestedRasterWorkers: options.requestedRasterWorkers,
        query: options.query,
        ...(launchKey === undefined ? {} : {launchKey}),
        ...(assetListVersion === undefined ? {} : {assetListVersion}),
    } as const;
    if (isGpuDisplay(display)) {
        const canvas = display.transferCanvas();
        post({...init, canvas}, [canvas]);
    } else {
        post(init);
    }
    stopWatchingResize = display.onResize(() => post({type: "resize", surface: display.surfaceSize()}));

    return {
        input,
        exit: () => post({type: "exit"}),
        stop: close,
        requestQuit: () => {
            post({type: "requestQuit"});
            return !closed;
        },
        reloadDataAssets: paths => {
            if (paths.length > 0) post({type: "reloadDataAssets", paths: [...paths]});
            return !closed;
        },
        onHostCommands: listener => subscribe(hostCommandListeners, listener),
        replyToHostCommands: reply => post({type: "hostReply", reply}),
        onQuitAnswer: listener => subscribe(quitAnswerListeners, listener),
        onLeaveConfirmation: listener => subscribe(leaveConfirmationListeners, listener),
        onClose: listener => {
            if (closed) listener();
            return subscribe(closeListeners, listener);
        },
    };
}
