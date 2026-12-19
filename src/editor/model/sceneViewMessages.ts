import type {EditorFrameInfo} from "../editorProtocol";
import {isFramedViewId} from "../project/dockPanelIds";
import type {FramedViewId} from "../project/dockPanelIds";
import type {ProjectWorldSurface} from "./projectWorldFrames";

export const SCENE_VIEW_MESSAGE_TYPE = "jsengine-scene-view";

type SceneViewType = typeof SCENE_VIEW_MESSAGE_TYPE;

interface SceneViewMessage {
    readonly type: SceneViewType;
    readonly view: FramedViewId;
}

export interface SceneViewOpenMessage extends SceneViewMessage {
    readonly kind: "open";
    readonly surface: ProjectWorldSurface;
}

export interface SceneViewResizeMessage extends SceneViewMessage {
    readonly kind: "resize";
    readonly surface: ProjectWorldSurface;
}

export interface SceneViewPresentedMessage extends SceneViewMessage {
    readonly kind: "presented";
    readonly returnedBuffer?: ArrayBuffer;
}

export interface SceneViewCloseMessage extends SceneViewMessage {
    readonly kind: "close";
}

export type SceneViewPageMessage = SceneViewOpenMessage | SceneViewResizeMessage | SceneViewPresentedMessage | SceneViewCloseMessage;

export type SceneViewFrameKind = "frame" | "pixelFrame" | "bitmapFrame";

export type SceneViewWorkerFields =
    | {readonly view: FramedViewId, readonly kind: SceneViewFrameKind, readonly frame: unknown, readonly info?: EditorFrameInfo}
    | {readonly view: FramedViewId, readonly kind: "repeatedFrame", readonly info: EditorFrameInfo}
    | {readonly view: FramedViewId, readonly kind: "error", readonly message: string};

function isWholeCount(value: unknown): boolean {
    return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function isProjectWorldSurface(value: unknown): value is ProjectWorldSurface {
    if (typeof value !== "object" || value === null) return false;
    const surface = value as Partial<Record<"kind" | "columns" | "rows" | "widthPx" | "heightPx", unknown>>;
    if (surface.kind === "cells") return isWholeCount(surface.columns) && isWholeCount(surface.rows);
    return surface.kind === "pixels" && isWholeCount(surface.widthPx) && isWholeCount(surface.heightPx);
}

function sceneViewFields(value: unknown): Record<string, unknown> | undefined {
    if (typeof value !== "object" || value === null) return undefined;
    const fields = value as Record<string, unknown>;
    return fields.type === SCENE_VIEW_MESSAGE_TYPE && isFramedViewId(fields.view) ? fields : undefined;
}

function isAbsentOrViewInfoOf(view: unknown, value: unknown): boolean {
    return value === undefined || (typeof value === "object" && value !== null && (value as {readonly view?: unknown}).view === view);
}

export function isSceneViewPageMessage(value: unknown): value is SceneViewPageMessage {
    const fields = sceneViewFields(value);
    if (fields === undefined) return false;
    switch (fields.kind) {
        case "open":
        case "resize":
            return isProjectWorldSurface(fields.surface);
        case "presented":
            return fields.returnedBuffer === undefined || fields.returnedBuffer instanceof ArrayBuffer;
        case "close":
            return true;
        default:
            return false;
    }
}

export function sceneViewWorkerFieldsOf(value: unknown): SceneViewWorkerFields | undefined {
    const fields = sceneViewFields(value);
    if (fields === undefined) return undefined;
    switch (fields.kind) {
        case "frame":
        case "pixelFrame":
        case "bitmapFrame":
            return isAbsentOrViewInfoOf(fields.view, fields.info) ? fields as unknown as SceneViewWorkerFields : undefined;
        case "repeatedFrame":
            return fields.info !== undefined && isAbsentOrViewInfoOf(fields.view, fields.info) ? fields as unknown as SceneViewWorkerFields : undefined;
        case "error":
            return typeof fields.message === "string" ? fields as unknown as SceneViewWorkerFields : undefined;
        default:
            return undefined;
    }
}
