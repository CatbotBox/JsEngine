import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorFrameInfo, EditorViewInfo} from "../editorProtocol";
import type {SceneViewId} from "../project/dockPanelIds";
import {ProjectSceneViews} from "./projectSceneViews";
import type {SceneViewPort} from "./sceneViewLink";
import {SCENE_VIEW_MESSAGE_TYPE} from "./sceneViewMessages";
import type {SceneViewPageMessage} from "./sceneViewMessages";

const VIEW: SceneViewId = "scene";
const NAME = "the demo";
const WIDTH_PX = 64, HEIGHT_PX = 32;
const SCREEN_UNIT_X = 8, SCREEN_UNIT_Y = 16;
const RGBA_BYTES = 4;

class FakePort implements SceneViewPort {
    public readonly posted: {readonly message: SceneViewPageMessage, readonly transfer: readonly Transferable[]}[] = [];
    private readonly listeners = new Set<(event: {readonly data: unknown}) => void>();

    public postMessage(message: SceneViewPageMessage, transfer: Transferable[]): void {
        this.posted.push({message, transfer});
    }

    public addEventListener(_type: "message", listener: (event: {readonly data: unknown}) => void): void {
        this.listeners.add(listener);
    }

    public removeEventListener(_type: "message", listener: (event: {readonly data: unknown}) => void): void {
        this.listeners.delete(listener);
    }

    public send(kind: string, frame: unknown, info?: EditorViewInfo): void {
        for (const listener of [...this.listeners]) listener({data: {type: SCENE_VIEW_MESSAGE_TYPE, view: VIEW, kind, frame, ...(info === undefined ? {} : {info})}});
    }

    public kinds(): string[] {
        return this.posted.map(({message}) => message.kind);
    }
}

class FakeBitmap {
    public closed = false;

    public constructor(public readonly width: number, public readonly height: number) {
    }

    public close(): void {
        this.closed = true;
    }
}

function viewInfo(): EditorViewInfo {
    return {view: VIEW, projection: "orthographic", worldToScreen: [], screenWidth: 1, screenHeight: 1, camera: {position: [0, 0, 0], rotation: [0, 0, 0, 1]}, bounds: [], colliders: [], sceneViews: [VIEW]};
}

function pixelFrame(): {readonly rgba: Uint8ClampedArray, readonly pixelsPerScreenUnitX: number, readonly pixelsPerScreenUnitY: number} {
    return {rgba: new Uint8ClampedArray(WIDTH_PX * HEIGHT_PX * RGBA_BYTES), pixelsPerScreenUnitX: SCREEN_UNIT_X, pixelsPerScreenUnitY: SCREEN_UNIT_Y};
}

function opened(backend: "cells" | "pixels" | "gpu"): {readonly views: ProjectSceneViews, readonly port: FakePort, readonly reports: string[], readonly infos: EditorFrameInfo[]} {
    const reports: string[] = [], infos: EditorFrameInfo[] = [];
    const views = new ProjectSceneViews(backend, () => NAME, (level, text) => reports.push(`${level}: ${text}`));
    views.frameInfo.onFrameInfo(info => infos.push(info));
    const port = new FakePort();
    views.attach(port);
    return {views, port, reports, infos};
}

describe("project scene views", () => {
    test("open a view hidden, follow its shown size, and close it on the worker", () => {
        const {views, port} = opened("pixels");
        const frames = views.open(VIEW);
        expect(views.open(VIEW)).toBe(frames);
        frames.show(WIDTH_PX, HEIGHT_PX);
        views.close(VIEW);
        expect(port.posted.map(({message}) => message)).toEqual([
            {type: SCENE_VIEW_MESSAGE_TYPE, view: VIEW, kind: "open", surface: {kind: "pixels", widthPx: 0, heightPx: 0}},
            {type: SCENE_VIEW_MESSAGE_TYPE, view: VIEW, kind: "resize", surface: {kind: "pixels", widthPx: WIDTH_PX, heightPx: HEIGHT_PX}},
            {type: SCENE_VIEW_MESSAGE_TYPE, view: VIEW, kind: "close"},
        ]);
        expect(views.openViews).toEqual([]);
    });

    test("a new worker gets every open view again at its current size, and the old one is told to close it", () => {
        const {views, port} = opened("cells");
        views.open(VIEW).show(WIDTH_PX, HEIGHT_PX);
        const next = new FakePort();
        views.attach(next);
        expect(port.kinds()).toEqual(["open", "resize", "close"]);
        expect(next.posted.map(({message}) => message)).toEqual([{type: SCENE_VIEW_MESSAGE_TYPE, view: VIEW, kind: "open", surface: {kind: "cells", columns: WIDTH_PX, rows: HEIGHT_PX}}]);
    });

    test("cell and pixel frames are shown until replaced, then acknowledged, pixel buffers going back; view info reaches the listeners", () => {
        const {views, port, infos} = opened("pixels");
        const frames = views.open(VIEW);
        const first = pixelFrame();
        port.send("pixelFrame", first, viewInfo());
        frames.frameShown();
        expect([frames.frame, frames.screenUnit, port.kinds()]).toEqual([first, {x: SCREEN_UNIT_X, y: SCREEN_UNIT_Y}, ["open"]]);
        port.send("pixelFrame", pixelFrame());
        frames.frameShown();
        expect(port.posted[1]).toEqual({message: {type: SCENE_VIEW_MESSAGE_TYPE, view: VIEW, kind: "presented", returnedBuffer: first.rgba.buffer as ArrayBuffer}, transfer: [first.rgba.buffer as ArrayBuffer]});
        expect(infos).toEqual([viewInfo()]);
    });

    test("a bitmap is acknowledged as soon as it is shown, sized like the view, and closed once replaced", () => {
        const {views, port} = opened("gpu");
        const frames = views.open(VIEW);
        frames.show(WIDTH_PX, HEIGHT_PX);
        const first = new FakeBitmap(WIDTH_PX, HEIGHT_PX), second = new FakeBitmap(WIDTH_PX, HEIGHT_PX);
        port.send("bitmapFrame", {bitmap: first, pixelsPerScreenUnitX: SCREEN_UNIT_X, pixelsPerScreenUnitY: SCREEN_UNIT_Y});
        frames.frameShown();
        frames.frameShown();
        expect(port.kinds()).toEqual(["open", "resize", "presented"]);
        expect(frames.frame).toEqual({bitmap: first, widthPx: WIDTH_PX, heightPx: HEIGHT_PX});
        port.send("bitmapFrame", {bitmap: second, pixelsPerScreenUnitX: SCREEN_UNIT_X, pixelsPerScreenUnitY: SCREEN_UNIT_Y});
        frames.frameShown();
        expect([first.closed, second.closed, port.kinds().length]).toEqual([true, false, 4]);
    });

    test("frames of another backend's kind are refused once with an error and their bitmaps closed", () => {
        const {views, port, reports} = opened("cells");
        const frames = views.open(VIEW);
        const bitmap = new FakeBitmap(WIDTH_PX, HEIGHT_PX);
        port.send("bitmapFrame", {bitmap, pixelsPerScreenUnitX: SCREEN_UNIT_X, pixelsPerScreenUnitY: SCREEN_UNIT_Y});
        port.send("pixelFrame", pixelFrame());
        expect([frames.frame, bitmap.closed]).toEqual([undefined, true]);
        expect(reports).toEqual([`error: ${NAME} sent bitmap frames to the Scene view, which cannot show them`]);
    });
});
