import {isInputEvent} from "../../engine/input/inputEventValidation";
import type {InputEvent} from "../../engine/input/inputEvent";
import {isCellFrame} from "../../backends/cells/cellFrame";
import type {CellFrame} from "../../backends/cells/cellFrame";
import {isPixelFrame} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {isHostCommandReply} from "../../engine/hostCommands/hostCommandReply";
import type {HostCommandReply} from "../../engine/hostCommands/hostCommandReply";
import type {UiScreenRect} from "../../engine/ui/node/uiHost";
import {isUiPointerShape} from "../../engine/ui/input/uiPointerShape";
import type {UiPointerShape} from "../../engine/ui/input/uiPointerShape";
import type {LeaveConfirmation, QuitRequestAnswer} from "../../engine/platform/platform";
import type {CoveredScreenEdges} from "../../engine/rendering/coveredScreenEdges";
import type {RunRepeat, TaskRunMode} from "../../engine/tasks/runOptions";

export interface CellSurfaceSize {
    readonly kind: "cells";
    readonly columns: number;
    readonly rows: number;
    readonly safeArea?: CoveredScreenEdges;
}

export interface PixelSurfaceSize {
    readonly kind: "pixels";
    readonly widthPx: number;
    readonly heightPx: number;
    readonly devicePixelRatio?: number;
    readonly safeArea?: CoveredScreenEdges;
}

export type SurfaceSize = CellSurfaceSize | PixelSurfaceSize;

export interface InitMessage {
    readonly type: "init";
    readonly surface: SurfaceSize;
    readonly requestedRasterWorkers?: number;
    readonly canvas?: OffscreenCanvas;
    readonly query?: string;
    readonly launchKey?: string;
    readonly assetListVersion?: string;
    readonly runMode?: TaskRunMode;
}

export interface ResizeMessage {
    readonly type: "resize";
    readonly surface: SurfaceSize;
}

export interface InputEventsMessage {
    readonly type: "inputEvents";
    readonly events: readonly InputEvent[];
}

export interface PresentedMessage {
    readonly type: "presented";
    readonly returnedBuffer?: ArrayBuffer;
}

export interface ReloadDataAssetsMessage {
    readonly type: "reloadDataAssets";
    readonly paths: readonly string[];
}

export interface HostReplyMessage {
    readonly type: "hostReply";
    readonly reply: HostCommandReply;
}

export interface ClipboardWrittenMessage {
    readonly type: "clipboardWritten";
    readonly copyId: number;
    readonly written: boolean;
}

export interface GpuCanvasMessage {
    readonly type: "gpuCanvas";
    readonly canvas: OffscreenCanvas;
}

export type PageToWorldMessage =
    | InitMessage
    | InputEventsMessage
    | ResizeMessage
    | PresentedMessage
    | ReloadDataAssetsMessage
    | HostReplyMessage
    | ClipboardWrittenMessage
    | GpuCanvasMessage
    | {readonly type: "requestQuit"}
    | {readonly type: "exit"}
    | {readonly type: "trigger"};

export interface FrameMessage {
    readonly type: "frame";
    readonly frame: CellFrame;
}

export interface PixelFrameMessage {
    readonly type: "pixelFrame";
    readonly frame: PixelFrame;
}

export interface StatusMessage {
    readonly type: "status";
    readonly text: string;
}

export interface ScreenUnitMessage {
    readonly type: "screenUnit";
    readonly pixelsPerScreenUnitX: number;
    readonly pixelsPerScreenUnitY: number;
}

export interface ClipboardTextMessage {
    readonly type: "clipboardText";
    readonly text: string;
}

export interface WriteClipboardMessage {
    readonly type: "writeClipboard";
    readonly text: string;
    readonly copyId: number;
}

export interface TextInputStateMessage {
    readonly type: "textInputState";
    readonly caretRect: UiScreenRect | null;
}

export interface ReloadForUpdateMessage {
    readonly type: "reloadForUpdate";
    readonly version: string;
}

export interface ForgetQueryParameterMessage {
    readonly type: "forgetQueryParameter";
    readonly name: string;
}

export interface PointerShapeMessage {
    readonly type: "pointerShape";
    readonly shape: UiPointerShape;
}

export interface HostCommandsMessage {
    readonly type: "hostCommands";
    readonly channels: readonly string[];
    readonly records: Float64Array;
    readonly payloads: readonly ArrayBuffer[];
}

export interface QuitAnswerMessage {
    readonly type: "quitAnswer";
    readonly answer: QuitRequestAnswer;
}

export interface LeaveConfirmationMessage {
    readonly type: "leaveConfirmation";
    readonly confirmation: LeaveConfirmation;
}

export type WorldToPageMessage =
    | FrameMessage
    | PixelFrameMessage
    | StatusMessage
    | ScreenUnitMessage
    | ClipboardTextMessage
    | WriteClipboardMessage
    | TextInputStateMessage
    | ForgetQueryParameterMessage
    | ReloadForUpdateMessage
    | PointerShapeMessage
    | HostCommandsMessage
    | QuitAnswerMessage
    | LeaveConfirmationMessage
    | {readonly type: "ready"}
    | {readonly type: "quit"}
    | {readonly type: "error", readonly message: string}
    | {readonly type: "newGpuCanvas"}
    | {readonly type: "gpuDeviceLost", readonly message: string}
    | {readonly type: "gpuUnavailable", readonly message: string};

const PAGE_TO_WORLD_TYPES: ReadonlySet<string> = new Set(["init", "inputEvents", "resize", "presented", "reloadDataAssets", "hostReply", "clipboardWritten", "gpuCanvas", "requestQuit", "exit", "trigger"]);
const WORLD_TO_PAGE_TYPES: ReadonlySet<string> = new Set([
    "frame", "pixelFrame", "status", "screenUnit", "clipboardText", "writeClipboard", "textInputState", "forgetQueryParameter", "reloadForUpdate", "pointerShape", "hostCommands", "quitAnswer", "leaveConfirmation", "ready", "quit", "error", "newGpuCanvas", "gpuDeviceLost", "gpuUnavailable",
]);
const QUIT_REQUEST_ANSWERS: ReadonlySet<unknown> = new Set<QuitRequestAnswer>(["asking", "quitting", "declined"]);
const LEAVE_CONFIRMATIONS: ReadonlySet<unknown> = new Set<LeaveConfirmation>(["confirm", "allow"]);
const RUN_REPEATS: ReadonlySet<unknown> = new Set<RunRepeat>(["once", "untilRemoved"]);
const WHOLE_SCREEN = 1;

function hasType(message: unknown, types: ReadonlySet<string>): boolean {
    return typeof message === "object" && message !== null && types.has((message as {type?: unknown}).type as string);
}

function isWholeCount(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveScale(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isExtent(value: unknown): value is number {
    return isFiniteNumber(value) && value >= 0;
}

export function isScreenRect(value: unknown): value is UiScreenRect {
    if (typeof value !== "object" || value === null) return false;
    const rect = value as {x?: unknown, y?: unknown, width?: unknown, height?: unknown};
    return isFiniteNumber(rect.x) && isFiniteNumber(rect.y) && isExtent(rect.width) && isExtent(rect.height);
}

function isOffscreenCanvas(value: unknown): value is OffscreenCanvas {
    return typeof OffscreenCanvas !== "undefined" && value instanceof OffscreenCanvas;
}

export function isWorkerRunMode(value: unknown): value is TaskRunMode {
    if (typeof value !== "object" || value === null) return false;
    const mode = value as {kind?: unknown, repeat?: unknown};
    return mode.kind === "freeRunning" || (mode.kind === "polled" && RUN_REPEATS.has(mode.repeat));
}

function leavesUncoveredPart(start: unknown, end: unknown): boolean {
    return isExtent(start) && isExtent(end) && start + end < WHOLE_SCREEN;
}

function isSafeArea(value: unknown): value is CoveredScreenEdges {
    if (typeof value !== "object" || value === null) return false;
    const {left, top, right, bottom} = value as {left?: unknown, top?: unknown, right?: unknown, bottom?: unknown};
    return leavesUncoveredPart(left, right) && leavesUncoveredPart(top, bottom);
}

export function isSurfaceSize(value: unknown): value is SurfaceSize {
    if (typeof value !== "object" || value === null) return false;
    const surface = value as {kind?: unknown, columns?: unknown, rows?: unknown, widthPx?: unknown, heightPx?: unknown, safeArea?: unknown};
    if (surface.safeArea !== undefined && !isSafeArea(surface.safeArea)) return false;
    switch (surface.kind) {
        case "cells":
            return isWholeCount(surface.columns) && isWholeCount(surface.rows);
        case "pixels":
            return isWholeCount(surface.widthPx) && isWholeCount(surface.heightPx);
        default:
            return false;
    }
}

export function isPageToWorldMessage(message: unknown): message is PageToWorldMessage {
    if (!hasType(message, PAGE_TO_WORLD_TYPES)) return false;
    const fields = message as {type: string, events?: unknown, surface?: unknown, returnedBuffer?: unknown, canvas?: unknown, query?: unknown, launchKey?: unknown, assetListVersion?: unknown, runMode?: unknown, paths?: unknown, reply?: unknown, copyId?: unknown, written?: unknown};
    switch (fields.type) {
        case "inputEvents":
            return Array.isArray(fields.events) && fields.events.every(isInputEvent);
        case "init":
            return isSurfaceSize(fields.surface) && (fields.canvas === undefined || isOffscreenCanvas(fields.canvas))
                && (fields.query === undefined || typeof fields.query === "string")
                && (fields.launchKey === undefined || typeof fields.launchKey === "string")
                && (fields.assetListVersion === undefined || typeof fields.assetListVersion === "string") && (fields.runMode === undefined || isWorkerRunMode(fields.runMode));
        case "resize":
            return isSurfaceSize(fields.surface);
        case "presented":
            return fields.returnedBuffer === undefined || fields.returnedBuffer instanceof ArrayBuffer;
        case "reloadDataAssets":
            return Array.isArray(fields.paths) && fields.paths.every(path => typeof path === "string");
        case "hostReply":
            return isHostCommandReply(fields.reply);
        case "clipboardWritten":
            return isWholeCount(fields.copyId) && typeof fields.written === "boolean";
        case "gpuCanvas":
            return isOffscreenCanvas(fields.canvas);
        default:
            return true;
    }
}

export function isWorldToPageMessage(message: unknown): message is WorldToPageMessage {
    if (!hasType(message, WORLD_TO_PAGE_TYPES)) return false;
    const fields = message as {
        type: string, frame?: unknown, text?: unknown, name?: unknown, version?: unknown, message?: unknown, pixelsPerScreenUnitX?: unknown, pixelsPerScreenUnitY?: unknown,
        caretRect?: unknown, shape?: unknown, channels?: unknown, records?: unknown, payloads?: unknown, answer?: unknown, confirmation?: unknown, copyId?: unknown,
    };
    switch (fields.type) {
        case "frame":
            return isCellFrame(fields.frame);
        case "pixelFrame":
            return isPixelFrame(fields.frame);
        case "forgetQueryParameter":
            return typeof fields.name === "string";
        case "reloadForUpdate":
            return typeof fields.version === "string";
        case "status":
        case "clipboardText":
            return typeof fields.text === "string";
        case "writeClipboard":
            return typeof fields.text === "string" && isWholeCount(fields.copyId);
        case "textInputState":
            return fields.caretRect === null || isScreenRect(fields.caretRect);
        case "pointerShape":
            return isUiPointerShape(fields.shape);
        case "screenUnit":
            return isPositiveScale(fields.pixelsPerScreenUnitX) && isPositiveScale(fields.pixelsPerScreenUnitY);
        case "hostCommands":
            return Array.isArray(fields.channels) && fields.records instanceof Float64Array && Array.isArray(fields.payloads);
        case "quitAnswer":
            return QUIT_REQUEST_ANSWERS.has(fields.answer);
        case "leaveConfirmation":
            return LEAVE_CONFIRMATIONS.has(fields.confirmation);
        case "error":
        case "gpuDeviceLost":
        case "gpuUnavailable":
            return typeof fields.message === "string";
        default:
            return true;
    }
}
