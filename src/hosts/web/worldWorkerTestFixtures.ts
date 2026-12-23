import {PageConnection} from "./worldWorkerPlatform";
import type {WorldWorkerScope} from "./worldWorkerPlatform";
import type {BrowserWorkerHost} from "./browserWorkers";
import type {MaybeAnimationFrameHost} from "./animationFrameScheduler";
import type {CellSurfaceSize, InitMessage, PageToWorldMessage, PixelSurfaceSize, WorldToPageMessage} from "./worldWorkerProtocol";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import type {FileSource} from "../../engine/platform/platform";
import type {CellFrame} from "../../backends/cells/cellFrame";
import {ScreenBuffer} from "../../backends/cells/screenBuffer";
import {CellRenderSettings} from "../../backends/cells/cellRenderSettings";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {TextColor} from "../../engine/rendering/textColor";
import {RGBA_BYTES_PER_PIXEL} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {Key} from "../../engine/input/key";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";

export const nextTask = () => new Promise<void>(done => setTimeout(done, 0));

interface PostedMessage {
    readonly message: WorldToPageMessage;
    readonly transfer: readonly ArrayBuffer[];
}

export class FakeScope implements WorldWorkerScope {
    public readonly sent: PostedMessage[] = [];
    public readonly navigator = {hardwareConcurrency: 6};
    private readonly listeners: ((event: {readonly data: unknown}) => void)[] = [];

    public constructor(host: BrowserWorkerHost & MaybeAnimationFrameHost = {}) {
        Object.assign(this, host);
    }

    public get posted(): WorldToPageMessage[] {
        return this.sent.map(entry => entry.message);
    }

    public postMessage(message: WorldToPageMessage, transfer: ArrayBuffer[] = []): void {
        this.sent.push({message, transfer});
    }

    public addEventListener(_type: "message", listener: (event: {readonly data: unknown}) => void): void {
        this.listeners.push(listener);
    }

    public send(message: PageToWorldMessage): void {
        for (const listener of [...this.listeners]) listener({data: message});
    }
}

export const CELL_SURFACE: CellSurfaceSize = {kind: "cells", columns: 100, rows: 30};
export const PIXEL_SURFACE: PixelSurfaceSize = {kind: "pixels", widthPx: 64, heightPx: 32};
export const INIT: InitMessage = {type: "init", surface: CELL_SURFACE, requestedRasterWorkers: 2};
export const PIXEL_INIT: InitMessage = {type: "init", surface: PIXEL_SURFACE, requestedRasterWorkers: 2};
export const UP_PRESSED: InputEvent = {type: "keyDown", key: Key.Up, repeat: false, ...NO_MODIFIERS};
export const UP_RELEASED: InputEvent = {type: "keyUp", key: Key.Up, ...NO_MODIFIERS};
export const TYPED_X: InputEvent = {type: "text", text: "x"};
export const LETTER_A = 0x41;
export const PIXELS_PER_SCREEN_UNIT_X = 8;
export const PIXELS_PER_SCREEN_UNIT_Y = 16;
export const FIRST_RED = 7;
export const JOIN_QUERY = "?join=ws://localhost:7777";
export const NO_QUERY = "";

export async function openConnection(scope: FakeScope = new FakeScope(), files: FileSource = new MemoryFileSource(), init: PageToWorldMessage = INIT): Promise<PageConnection> {
    const opening = PageConnection.open(scope, files);
    scope.send(init);
    return await opening;
}

export async function openGpuConnection(scope: FakeScope = new FakeScope(), canvas: OffscreenCanvas = offscreenCanvas(), init: InitMessage = PIXEL_INIT): Promise<PageConnection> {
    return await withOffscreenCanvasGlobal(() => openConnection(scope, new MemoryFileSource(), {...init, canvas}));
}

export function pixelFrame(widthPx: number, heightPx: number, firstRed: number = FIRST_RED): PixelFrame {
    const rgba = new Uint8ClampedArray(widthPx * heightPx * RGBA_BYTES_PER_PIXEL);
    rgba[0] = firstRed;
    return {widthPx, heightPx, rgba, pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y};
}

export function frameWithText(columns: number, rows: number, glyph: number = LETTER_A): CellFrame {
    const screenSize = new ScreenSize();
    screenSize.x = columns;
    screenSize.y = rows;
    const buffer = new ScreenBuffer();
    buffer.beginFrame({screenSize}, CellRenderSettings.DEFAULT_BACKGROUND_STYLE);
    buffer.setText(0, 0, 0, glyph, TextColor.GREEN, TextColor.DEFAULT);
    return buffer.toCellFrame();
}
