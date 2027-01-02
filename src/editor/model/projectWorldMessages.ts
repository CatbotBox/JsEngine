import {hostCommandBatchProblem} from "../../engine/hostCommands/hostCommandBatch";
import type {HostCommandBatch} from "../../engine/hostCommands/hostCommandBatch";
import type {HostCommandReply} from "../../engine/hostCommands/hostCommandReply";
import type {TaskRunMode} from "../../engine/tasks/runOptions";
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
const TRIGGER_MESSAGE_TYPE = "trigger";
export const HOST_COMMANDS_MESSAGE_TYPE = "hostCommands";
const HOST_REPLY_MESSAGE_TYPE = "hostReply";

export const TRIGGER_MESSAGE = {type: TRIGGER_MESSAGE_TYPE} as const;

export interface WorldMessageFields {
    readonly type?: unknown;
    readonly message?: unknown;
    readonly frame?: unknown;
}

interface HostCommandFields extends WorldMessageFields {
    readonly channels?: unknown;
    readonly records?: unknown;
    readonly payloads?: unknown;
}

export function hostCommandBatchOf(data: unknown): HostCommandBatch | undefined {
    const {type, channels, records, payloads}: HostCommandFields = worldMessageFieldsOf(data);
    if (type !== HOST_COMMANDS_MESSAGE_TYPE || !Array.isArray(channels) || !(records instanceof Float64Array) || !Array.isArray(payloads)) return undefined;
    const batch: HostCommandBatch = {channels, records, payloads};
    return hostCommandBatchProblem(batch) === undefined ? batch : undefined;
}

export function hostReplyMessage(reply: HostCommandReply): unknown {
    return {type: HOST_REPLY_MESSAGE_TYPE, reply};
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

export function pixelFrameReturningBuffer(frame: unknown, acknowledge: () => void, returnBuffer: (buffer: ArrayBuffer) => void): ProjectWorldFrame {
    const fields: PixelFrameFields = typeof frame === "object" && frame !== null ? frame : {};
    const returnedBuffer = rgbaBufferOf(fields), screenUnit = screenUnitOfFields(fields);
    return {frame, screenUnit, release: returnedBuffer === undefined ? acknowledge : () => returnBuffer(returnedBuffer)};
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
    if (fields.type === PIXEL_FRAME_MESSAGE_TYPE) {
        return pixelFrameReturningBuffer(fields.frame, () => post({type: PRESENTED_MESSAGE_TYPE}), returnedBuffer => post({type: PRESENTED_MESSAGE_TYPE, returnedBuffer}, [returnedBuffer]));
    }
    return undefined;
}

export function carriesProjectWorldFrame(data: unknown): boolean {
    if (isGameViewBitmapFrameMessage(data)) return true;
    const type = worldMessageFieldsOf(data).type;
    return type === CELL_FRAME_MESSAGE_TYPE || type === PIXEL_FRAME_MESSAGE_TYPE;
}

function launchQueryFields(launchQueryOrNone: string | undefined): {readonly query?: string} {
    return launchQueryOrNone === undefined ? {} : {query: launchQueryOrNone};
}

export function initCellsOrPixelsWorld(worker: ProjectWorker, surface: ProjectWorldSurface, runMode: TaskRunMode, launchQueryOrNone?: string): void {
    worker.postMessage({type: INIT_MESSAGE_TYPE, surface, runMode, ...launchQueryFields(launchQueryOrNone)});
}

export function initGpuWorld(worker: ProjectWorker, surface: ProjectWorldSurface, createCanvas: ProjectWorldCanvasFactory, runMode: TaskRunMode, launchQueryOrNone?: string): void {
    const widthPx = surface.kind === "pixels" ? surface.widthPx : MIN_CANVAS_PX, heightPx = surface.kind === "pixels" ? surface.heightPx : MIN_CANVAS_PX;
    const canvas = createCanvas(Math.max(MIN_CANVAS_PX, widthPx), Math.max(MIN_CANVAS_PX, heightPx));
    worker.postMessage({type: GAME_VIEW_MESSAGE_TYPE, kind: "sendBitmaps"});
    worker.postMessage({type: INIT_MESSAGE_TYPE, surface, canvas, runMode, ...launchQueryFields(launchQueryOrNone)}, [canvas]);
}
