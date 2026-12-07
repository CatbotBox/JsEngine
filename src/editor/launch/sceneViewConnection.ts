import type {CellFrame} from "../../backends/cells/cellFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import type {BitmapWorldDisplay} from "../../hosts/web/bitmapCanvasDisplay";
import {discardBitmapFrame} from "../../hosts/web/bitmapFrame";
import type {BitmapFrame} from "../../hosts/web/bitmapFrame";
import {startingStatus} from "../../hosts/web/worldWorkerPage";
import type {PageTransferable} from "../../hosts/web/worldWorkerPage";
import type {CellWorldDisplay, PixelWorldDisplay} from "../../hosts/web/worldDisplay";
import type {EditorFrameInfo} from "../editorProtocol";
import {linkSceneView, sceneViewFailureMessage, sceneViewMismatchMessage} from "../model/sceneViewLink";
import type {SceneViewAcknowledgements, SceneViewLink, SceneViewSink} from "../model/sceneViewLink";
import type {SceneViewFrameKind} from "../model/sceneViewMessages";
import type {FramedViewId} from "../project/dockPanelIds";
import {isSceneViewWorkerMessage} from "./sceneViewProtocol";
import type {SceneViewPageMessage} from "./sceneViewProtocol";

export {sceneViewFailureMessage, sceneViewMismatchMessage} from "../model/sceneViewLink";

type WorkerMessageListener = (event: {readonly data: unknown}) => void;

export type SceneViewDisplay = CellWorldDisplay | PixelWorldDisplay | BitmapWorldDisplay;

export interface SceneViewWorker {
    postMessage(message: SceneViewPageMessage, transfer: PageTransferable[]): void;
    addEventListener(type: "message", listener: WorkerMessageListener): void;
    removeEventListener(type: "message", listener: WorkerMessageListener): void;
}

export type SceneViewConnection = SceneViewLink;

export interface SceneViewConnectionOptions {
    readonly view: FramedViewId;
    readonly name: string;
    readonly shown: boolean;
    readonly frameInfo?: (info: EditorFrameInfo) => void;
}

function presentOn(display: SceneViewDisplay, name: string, kind: SceneViewFrameKind, frame: unknown, acknowledgements: SceneViewAcknowledgements): void {
    switch (kind) {
        case "frame":
            if ("presentCells" in display) display.presentCells(frame as CellFrame, () => acknowledgements.acknowledge());
            else display.showError(sceneViewMismatchMessage(name, "cells"));
            return;
        case "pixelFrame": {
            const pixels = frame as PixelFrame;
            if ("presentPixels" in display) display.presentPixels(pixels, () => acknowledgements.returnBuffer(pixels.rgba.buffer as ArrayBuffer));
            else display.showError(sceneViewMismatchMessage(name, "pixels"));
            return;
        }
        case "bitmapFrame":
            if ("presentBitmap" in display) {
                display.presentBitmap(frame as BitmapFrame, () => acknowledgements.acknowledge());
                return;
            }
            discardBitmapFrame(frame as BitmapFrame);
            display.showError(sceneViewMismatchMessage(name, "bitmap"));
    }
}

function displaySink(display: SceneViewDisplay, name: string): SceneViewSink {
    return {
        surfaceSize: () => display.surfaceSize(),
        onResize: listener => display.onResize(listener),
        starting: () => display.showStatus(startingStatus(name)),
        ready: () => display.hideStatus(),
        failed: reason => display.showError(sceneViewFailureMessage(name, reason)),
        present: (kind, frame, acknowledgements) => presentOn(display, name, kind, frame, acknowledgements),
    };
}

export function connectSceneView(display: SceneViewDisplay, worker: SceneViewWorker, options: SceneViewConnectionOptions): SceneViewConnection {
    return linkSceneView(displaySink(display, options.name), worker, {view: options.view, shown: options.shown, frameInfo: options.frameInfo, accepts: isSceneViewWorkerMessage});
}
