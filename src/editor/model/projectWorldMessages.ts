import {GAME_VIEW_MESSAGE_TYPE, isGameViewBitmapFrameMessage} from "../project/gameViewProtocol";
import type {ProjectScreenUnit, ProjectWorldFrame, ProjectWorldSurface} from "./projectWorldFrames";
import {screenUnitOfFields} from "./projectWorldInputMessages";
import type {ScreenUnitFields} from "./projectWorldInputMessages";
import type {ProjectWorker} from "./projectWorker";

export type ProjectWorldPost = (message: unknown, transfer?: Transferable[]) => void;

export type ProjectWorldCanvasFactory = (widthPx: number, heightPx: number) => OffscreenCanvas;

const INIT_MESSAGE_TYPE = "init";
const MIN_CANVAS_PX = 1;
const CELL_FRAME_MESSAGE_TYPE = "frame";
const PIXEL_FRAME_MESSAGE_TYPE = "pixelFrame";
const PRESENTED_MESSAGE_TYPE = "presented";

export interface WorldMessageFields {
    readonly type?: unknown;
    readonly message?: unknown;
    readonly frame?: unknown;
}

interface PixelFrameFields extends ScreenUnitFields {
    readonly rgba?: unknown;
}

export function worldMessageFieldsOf(data: unknown): WorldMessageFields {
    return typeof data === "object" && data !== null ? data as WorldMessageFields : {};
}

function rgbaBufferOf(frame: PixelFrameFields): ArrayBuffer | undefined {
    const rgba = frame.rgba;
    return rgba instanceof Uint8ClampedArray && rgba.buffer instanceof ArrayBuffer ? rgba.buffer : undefined;
}

function acknowledging(frame: unknown, post: ProjectWorldPost, screenUnit?: ProjectScreenUnit): ProjectWorldFrame {
    return {frame, screenUnit, release: () => post({type: PRESENTED_MESSAGE_TYPE})};
}

function returningBufferOf(frame: unknown, post: ProjectWorldPost): ProjectWorldFrame {
    const fields: PixelFrameFields = typeof frame === "object" && frame !== null ? frame : {};
    const returnedBuffer = rgbaBufferOf(fields), screenUnit = screenUnitOfFields(fields);
    if (returnedBuffer === undefined) return acknowledging(frame, post, screenUnit);
    return {frame, screenUnit, release: () => post({type: PRESENTED_MESSAGE_TYPE, returnedBuffer}, [returnedBuffer])};
}

export function projectWorldFrameOf(data: unknown, post: ProjectWorldPost, bitmapScreenUnit?: ProjectScreenUnit): ProjectWorldFrame | undefined {
    if (isGameViewBitmapFrameMessage(data)) {
        const frame = data.frame;
        return {
            frame,
            screenUnit: bitmapScreenUnit,
            release: () => {
                frame.bitmap.close();
                post({type: GAME_VIEW_MESSAGE_TYPE, kind: PRESENTED_MESSAGE_TYPE});
            },
        };
    }
    const fields = worldMessageFieldsOf(data);
    if (fields.type === CELL_FRAME_MESSAGE_TYPE) return acknowledging(fields.frame, post);
    if (fields.type === PIXEL_FRAME_MESSAGE_TYPE) return returningBufferOf(fields.frame, post);
    return undefined;
}

export function initCellsOrPixelsWorld(worker: ProjectWorker, surface: ProjectWorldSurface): void {
    worker.postMessage({type: INIT_MESSAGE_TYPE, surface});
}

export function initGpuWorld(worker: ProjectWorker, surface: ProjectWorldSurface, createCanvas: ProjectWorldCanvasFactory): void {
    const widthPx = surface.kind === "pixels" ? surface.widthPx : MIN_CANVAS_PX, heightPx = surface.kind === "pixels" ? surface.heightPx : MIN_CANVAS_PX;
    const canvas = createCanvas(Math.max(MIN_CANVAS_PX, widthPx), Math.max(MIN_CANVAS_PX, heightPx));
    worker.postMessage({type: GAME_VIEW_MESSAGE_TYPE, kind: "sendBitmaps"});
    worker.postMessage({type: INIT_MESSAGE_TYPE, surface, canvas}, [canvas]);
}
