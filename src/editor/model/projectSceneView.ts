import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {EditorFrameInfo} from "../editorProtocol";
import type {FramedViewId} from "../project/dockPanelIds";
import type {EditorNoticeLevel} from "./editorSession";
import {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorldFrame, ProjectWorldSurface} from "./projectWorldFrames";
import {pixelFrameReturningBuffer} from "./projectWorldMessages";
import {OWN_SIZE} from "./projectUiView";
import type {SceneViewSizing} from "./projectUiView";
import {linkSceneView, sceneViewFailureMessage, sceneViewMismatchMessage} from "./sceneViewLink";
import type {SceneViewAcknowledgements, SceneViewLink, SceneViewPort, SceneViewSink} from "./sceneViewLink";
import type {SceneViewFrameKind} from "./sceneViewMessages";

export type SceneViewReport = (level: EditorNoticeLevel, text: string) => void;

interface BitmapFields {
    readonly bitmap?: {readonly width?: unknown, readonly height?: unknown, readonly close?: unknown};
    readonly pixelsPerScreenUnitX?: unknown;
    readonly pixelsPerScreenUnitY?: unknown;
}

interface ClosableBitmap {
    readonly width: number;
    readonly height: number;

    close(): void;
}

const SHOWN = true;
const KIND_OF_FRAME: Readonly<Record<SceneViewFrameKind, RenderBackendKind>> = {frame: "cells", pixelFrame: "pixels", bitmapFrame: "gpu"};
const SENT_FRAMES: Readonly<Record<SceneViewFrameKind, string>> = {frame: "cells", pixelFrame: "pixels", bitmapFrame: "bitmap"};

function isPositive(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function bitmapOf(frame: unknown): BitmapFields & {readonly bitmap: ClosableBitmap} | undefined {
    const fields = (typeof frame === "object" && frame !== null ? frame : {}) as BitmapFields;
    const bitmap = fields.bitmap;
    const valid = bitmap !== undefined && typeof bitmap.close === "function" && isPositive(bitmap.width) && isPositive(bitmap.height);
    return valid ? fields as BitmapFields & {readonly bitmap: ClosableBitmap} : undefined;
}

function shownSizeOf(surface: ProjectWorldSurface, bitmap: ClosableBitmap): {readonly widthPx: number, readonly heightPx: number} {
    return surface.kind === "pixels" && surface.widthPx > 0 && surface.heightPx > 0 ? {widthPx: surface.widthPx, heightPx: surface.heightPx} : {widthPx: bitmap.width, heightPx: bitmap.height};
}

export class ProjectSceneView implements SceneViewSink {
    public readonly frames: ProjectWorldFrames;
    private link: SceneViewLink | undefined;
    private mismatchReported = false;

    public constructor(public readonly view: FramedViewId, private readonly name: string, backend: RenderBackendKind, private readonly report: SceneViewReport, private readonly frameInfo: (info: EditorFrameInfo) => void,
        private readonly sizing: SceneViewSizing = OWN_SIZE) {
        this.frames = new ProjectWorldFrames(backend);
    }

    public attach(portOrNone: SceneViewPort | undefined): void {
        this.link?.close();
        this.frames.clear();
        this.link = portOrNone === undefined ? undefined : linkSceneView(this, portOrNone, {view: this.view, shown: SHOWN, frameInfo: this.frameInfo});
    }

    public dispose(): void {
        this.attach(undefined);
    }

    public surfaceSize(): ProjectWorldSurface {
        return this.sizing.surfaceSize(this.frames);
    }

    public onResize(listener: () => void): () => void {
        return this.sizing.onResize(this.frames, listener);
    }

    public starting(): void {
    }

    public ready(): void {
    }

    public failed(reason: string): void {
        this.report("error", sceneViewFailureMessage(this.name, reason));
    }

    public present(kind: SceneViewFrameKind, frame: unknown, acknowledgements: SceneViewAcknowledgements): void {
        const shown = KIND_OF_FRAME[kind] === this.frames.backend ? this.frameOf(kind, frame, acknowledgements) : undefined;
        if (shown !== undefined) {
            this.frames.receive(shown);
            return;
        }
        bitmapOf(frame)?.bitmap.close();
        if (this.mismatchReported) return;
        this.mismatchReported = true;
        this.report("error", sceneViewMismatchMessage(this.name, SENT_FRAMES[kind]));
    }

    private frameOf(kind: SceneViewFrameKind, frame: unknown, acknowledgements: SceneViewAcknowledgements): ProjectWorldFrame | undefined {
        if (kind === "frame") return {frame, release: () => acknowledgements.acknowledge()};
        if (kind === "pixelFrame") return pixelFrameReturningBuffer(frame, () => acknowledgements.acknowledge(), buffer => acknowledgements.returnBuffer(buffer));
        const fields = bitmapOf(frame);
        if (fields === undefined || !isPositive(fields.pixelsPerScreenUnitX) || !isPositive(fields.pixelsPerScreenUnitY)) return undefined;
        const bitmap = fields.bitmap;
        return {
            frame: {bitmap, ...shownSizeOf(this.frames.surface, bitmap)},
            screenUnit: {x: fields.pixelsPerScreenUnitX, y: fields.pixelsPerScreenUnitY},
            firstShown: () => acknowledgements.acknowledge(),
            release: () => bitmap.close(),
        };
    }
}
