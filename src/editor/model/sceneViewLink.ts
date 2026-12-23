import type {EditorFrameInfo} from "../editorProtocol";
import type {FramedViewId} from "../project/dockPanelIds";
import type {ProjectWorldSurface} from "./projectWorldFrames";
import {SCENE_VIEW_MESSAGE_TYPE, sceneViewWorkerFieldsOf} from "./sceneViewMessages";
import type {SceneViewFrameKind, SceneViewPageMessage} from "./sceneViewMessages";

type WorkerMessageListener = (event: {readonly data: unknown}) => void;

export interface SceneViewPort {
    postMessage(message: SceneViewPageMessage, transfer: Transferable[]): void;
    addEventListener(type: "message", listener: WorkerMessageListener): void;
    removeEventListener(type: "message", listener: WorkerMessageListener): void;
}

export interface SceneViewAcknowledgements {
    acknowledge(): void;
    returnBuffer(buffer: ArrayBuffer): void;
}

export interface SceneViewSink {
    surfaceSize(): ProjectWorldSurface;
    onResize(listener: () => void): () => void;
    starting(): void;
    ready(): void;
    failed(reason: string): void;
    present(kind: SceneViewFrameKind, frame: unknown, acknowledgements: SceneViewAcknowledgements): void;
}

export interface SceneViewLink {
    close(): void;
}

export interface SceneViewLinkOptions {
    readonly view: FramedViewId;
    readonly frameInfo?: (info: EditorFrameInfo) => void;
}

const READY_MESSAGE_TYPE = "ready";

function isReadyMessage(data: unknown): boolean {
    return typeof data === "object" && data !== null && (data as {readonly type?: unknown}).type === READY_MESSAGE_TYPE;
}

export function sceneViewMismatchMessage(name: string, sent: string): string {
    return `${name} sent ${sent} frames to the Scene view, which cannot show them`;
}

export function sceneViewFailureMessage(name: string, reason: string): string {
    return `The Scene view of ${name} could not start: ${reason}`;
}

export function linkSceneView(sink: SceneViewSink, port: SceneViewPort, options: SceneViewLinkOptions): SceneViewLink {
    const view = options.view;
    let closed = false;
    const post = (message: SceneViewPageMessage, transfer: Transferable[] = []): void => {
        if (!closed) port.postMessage(message, transfer);
    };
    const acknowledgements: SceneViewAcknowledgements = {
        acknowledge: () => post({type: SCENE_VIEW_MESSAGE_TYPE, view, kind: "presented"}),
        returnBuffer: returnedBuffer => post({type: SCENE_VIEW_MESSAGE_TYPE, view, kind: "presented", returnedBuffer}, [returnedBuffer]),
    };
    const receive = (event: {readonly data: unknown}): void => {
        if (closed) return;
        const fields = sceneViewWorkerFieldsOf(event.data);
        if (fields === undefined) {
            if (isReadyMessage(event.data)) sink.ready();
            return;
        }
        if (fields.view !== view) return;
        if (fields.kind === "error") {
            sink.failed(fields.message);
            return;
        }
        if (fields.kind === "repeatedFrame") {
            options.frameInfo?.(fields.info);
            return;
        }
        sink.present(fields.kind, fields.frame, acknowledgements);
        if (fields.info !== undefined) options.frameInfo?.(fields.info);
    };
    port.addEventListener("message", receive);
    sink.starting();
    post({type: SCENE_VIEW_MESSAGE_TYPE, view, kind: "open", surface: sink.surfaceSize()});
    const stopWatchingResize = sink.onResize(() => post({type: SCENE_VIEW_MESSAGE_TYPE, view, kind: "resize", surface: sink.surfaceSize()}));
    return {
        close: () => {
            if (closed) return;
            post({type: SCENE_VIEW_MESSAGE_TYPE, view, kind: "close"});
            closed = true;
            stopWatchingResize();
            port.removeEventListener("message", receive);
        },
    };
}
