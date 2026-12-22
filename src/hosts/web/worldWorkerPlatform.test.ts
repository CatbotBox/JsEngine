import {describe, expect, test} from "../../engine/testing/harness";
import {PageConnection} from "./worldWorkerPlatform";
import type {MaybeAnimationFrameHost} from "./animationFrameScheduler";
import {DISPLAY_CAPPED_PACING, displayPacing, intervalPacing} from "../../engine/platform/framePacing";
import type {RendererKind} from "../../engine/core/activeRenderers";
import {isWorldToPageMessage} from "./worldWorkerProtocol";
import type {PageToWorldMessage} from "./worldWorkerProtocol";
import {MemoryFileSource, MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {CellPresenterResource} from "../../backends/cells/cellPresenterResource";
import {cellFrameBuffers, CellKind} from "../../backends/cells/cellFrame";
import {inflate} from "../../engine/assets/image/inflate";
import {World} from "../../engine/core/world";
import {RootSystemGroup} from "../../engine/core/rootSystemGroup";
import {System} from "../../engine/core/system";
import {Camera} from "../../engine/rendering/camera";
import {CellRenderSystemGroup} from "../../backends/cells/cellRenderSystemGroup";
import {PixelPresenterResource} from "../../backends/pixels/pixelPresenterResource";
import {pixelFrameBuffers, RGBA_BYTES_PER_PIXEL} from "../../backends/pixels/pixelFrame";
import type {PixelFrame} from "../../backends/pixels/pixelFrame";
import {PixelRenderSystemGroup} from "../../backends/pixels/pixelRenderSystemGroup";
import {Input} from "../../engine/input/input";
import {Key} from "../../engine/input/key";
import {
    FakeScope,
    FIRST_RED,
    frameWithText,
    INIT,
    LETTER_A,
    nextTask,
    openConnection,
    PIXEL_INIT,
    PIXEL_SURFACE,
    pixelFrame,
    PIXELS_PER_SCREEN_UNIT_X,
    PIXELS_PER_SCREEN_UNIT_Y,
    TYPED_X,
    UP_PRESSED,
    UP_RELEASED,
} from "./worldWorkerTestFixtures";
import {fakeBrowserHost} from "./browserWorkerTestFixtures";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";
import {MS_PER_SECOND} from "../../engine/math/units";
import {FREE_RUNNING, POLLED_ONCE} from "../../engine/tasks/runOptions";

const GPU_RENDERER: RendererKind = "gpu";
const DEFAULT_RENDER_RATE = 60;
const DEFAULT_FRAME_INTERVAL_MS = MS_PER_SECOND / DEFAULT_RENDER_RATE;

function openPixelConnection(scope: FakeScope = new FakeScope()): Promise<PageConnection> {
    return openConnection(scope, new MemoryFileSource(), PIXEL_INIT);
}

describe("PageConnection (the world worker's platform)", () => {
    test("opens on init: the size, thread request, cores, files and inflate", async () => {
        const scope = new FakeScope();
        const files = new MemoryFileSource();
        let opened = false;
        const opening = PageConnection.open(scope, files).then(connection => {
            opened = true;
            return connection;
        });
        scope.send({type: "inputEvents", events: [TYPED_X]});
        await nextTask();
        expect(opened).toBe(false);

        scope.send(INIT);
        const connection = await opening;
        const {platform} = connection;
        const presenter = connection.cellPresenter();
        expect(presenter.size()).toEqual({columns: 100, rows: 30});
        expect(platform.requestedRasterWorkers!()).toBe(2);
        expect(platform.hardwareConcurrency()).toBe(6);
        expect(platform.files).toBe(files);
        expect(platform.inflate).toBe(inflate);
        expect(Object.keys(presenter).sort()).toEqual(["backlogged", "onResize", "present", "size", "start", "stop"]);
        expect(platform.now()).toBeGreaterThan(-1);
    });

    test("input events reach the connected Input only while it is connected, in order", async () => {
        const scope = new FakeScope();
        const connection = await openConnection(scope);
        const input = new Input();
        scope.send({type: "inputEvents", events: [TYPED_X]});
        const disconnect = connection.connectInput(input);
        scope.send({type: "inputEvents", events: [UP_PRESSED, TYPED_X]});
        scope.send({type: "inputEvents", events: [UP_RELEASED, {type: "pointerMove", x: Number.NaN}]} as unknown as PageToWorldMessage);
        disconnect();
        scope.send({type: "inputEvents", events: [UP_RELEASED]});
        input.beginFrame();
        expect(input.events).toEqual([UP_PRESSED, TYPED_X]);
        expect(input.keyHeld(Key.Up)).toBe(true);
    });

    test("resize messages change the size and notify subscribers until they unsubscribe", async () => {
        const scope = new FakeScope();
        const presenter = (await openConnection(scope)).cellPresenter();
        let resizes = 0;
        const stop = presenter.onResize(() => resizes++);
        scope.send({type: "resize", surface: {kind: "cells", columns: 80, rows: 20}});
        expect(presenter.size()).toEqual({columns: 80, rows: 20});
        expect(resizes).toBe(1);
        stop();
        scope.send({type: "resize", surface: {kind: "cells", columns: 90, rows: 25}});
        expect(resizes).toBe(1);
        expect(presenter.size()).toEqual({columns: 90, rows: 25});
    });

    test("a pixel page opens a pixel presenter sized by the page's surface, which follows pixel resizes", async () => {
        const scope = new FakeScope();
        const connection = await openPixelConnection(scope);
        const presenter = connection.pixelPresenter();
        expect(connection.pixelPresenter()).toBe(presenter);
        expect(presenter.size()).toEqual({kind: "pixels", widthPx: 64, heightPx: 32});
        expect(Object.keys(presenter).sort()).toEqual(["backlogged", "onResize", "present", "size", "start", "stop"]);
        let resizes = 0;
        presenter.onResize(() => resizes++);
        scope.send({type: "resize", surface: {kind: "pixels", widthPx: 128, heightPx: 48}});
        expect(presenter.size()).toEqual({kind: "pixels", widthPx: 128, heightPx: 48});
        expect(resizes).toBe(1);
        scope.send({type: "resize", surface: {kind: "cells", columns: 80, rows: 20}});
        expect(presenter.size()).toEqual({kind: "pixels", widthPx: 128, heightPx: 48});
        expect(resizes).toBe(1);
    });

    test("asking for the other backend's presenter throws, naming both surfaces", async () => {
        const cells = await openConnection();
        expect(() => cells.pixelPresenter()).toThrow("The page shows a cells surface, so this world cannot present pixels");
        expect(cells.cellPresenter()).toBe(cells.cellPresenter());
        const pixels = await openPixelConnection();
        expect(() => pixels.cellPresenter()).toThrow("The page shows a pixels surface, so this world cannot present cells");
        expect(() => pixels.cellPresenter()).toThrow("?backend=cells");
    });

    test("pagehide runs each exit callback once; a cancelled one never", async () => {
        const scope = new FakeScope();
        const {platform} = await openConnection(scope);
        let exits = 0;
        platform.onExit(() => exits++);
        const cancel = platform.onExit(() => exits += 10);
        cancel();
        scope.send({type: "exit"});
        scope.send({type: "exit"});
        expect(exits).toBe(1);
    });

    test("data asset reloads reach each listener until it unsubscribes", async () => {
        const scope = new FakeScope();
        const page = await openConnection(scope);
        const received: (readonly string[])[] = [];
        const stop = page.onReloadDataAssets(paths => received.push(paths));
        scope.send({type: "reloadDataAssets", paths: ["assets/config.asset.json"]});
        stop();
        scope.send({type: "reloadDataAssets", paths: ["assets/input.asset.json"]});
        expect(received).toEqual([["assets/config.asset.json"]]);
    });

    test("each presented frame is posted at once as its own copy, with every buffer transferred", async () => {
        const scope = new FakeScope();
        const presenter = (await openConnection(scope)).cellPresenter();
        const frame = frameWithText(4, 2);
        presenter.present(frame, "full");
        expect(scope.sent.length).toBe(1);
        const {message, transfer} = scope.sent[0];
        if (message.type !== "frame") throw new Error(`expected a frame, got ${message.type}`);
        expect(message.frame).toEqual(frame);
        expect(isWorldToPageMessage(message)).toBe(true);
        expect(transfer).toEqual(cellFrameBuffers(message.frame));
        expect(cellFrameBuffers(frame).some(buffer => transfer.includes(buffer))).toBe(false);

        frame.glyph[0] = LETTER_A + 1;
        expect(message.frame.glyph[0]).toBe(LETTER_A);
    });

    test("each presented pixel frame is posted at once as its own copy, with its buffer transferred", async () => {
        const scope = new FakeScope();
        const presenter = (await openPixelConnection(scope)).pixelPresenter();
        const reusedBuffer = new ArrayBuffer(64 * 32 * RGBA_BYTES_PER_PIXEL * 2);
        const rgba = new Uint8ClampedArray(reusedBuffer, 0, 4 * 2 * RGBA_BYTES_PER_PIXEL);
        rgba[0] = FIRST_RED;
        const frame: PixelFrame = {widthPx: 4, heightPx: 2, rgba, pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y};
        presenter.present(frame);
        expect(scope.sent.length).toBe(1);
        const {message, transfer} = scope.sent[0];
        if (message.type !== "pixelFrame") throw new Error(`expected a pixel frame, got ${message.type}`);
        expect(message.frame).toEqual(frame);
        expect(isWorldToPageMessage(message)).toBe(true);
        expect(transfer).toEqual(pixelFrameBuffers(message.frame));
        expect(transfer.length).toBe(1);
        expect(transfer[0]).not.toBe(reusedBuffer);
        expect(transfer[0].byteLength).toBe(rgba.length);

        rgba[0] = FIRST_RED + 1;
        expect(message.frame.rgba[0]).toBe(FIRST_RED);
    });

    test("a pixel buffer the page returns with presented carries the next frame of its size", async () => {
        const scope = new FakeScope();
        const presenter = (await openPixelConnection(scope)).pixelPresenter();
        const returned = new ArrayBuffer(4 * 2 * RGBA_BYTES_PER_PIXEL);
        scope.send({type: "presented", returnedBuffer: returned});
        const frame = pixelFrame(4, 2);
        presenter.present(frame);
        const {message, transfer} = scope.sent[0];
        if (message.type !== "pixelFrame") throw new Error(`expected a pixel frame, got ${message.type}`);
        expect(transfer).toEqual([returned]);
        expect(message.frame.rgba.buffer).toBe(returned);
        expect(message.frame).toEqual(frame);

        scope.send({type: "presented", returnedBuffer: new ArrayBuffer(2 * 2 * RGBA_BYTES_PER_PIXEL)});
        presenter.present(frame);
        const resized = scope.sent[1].transfer[0];
        expect(resized.byteLength).toBe(frame.rgba.length);
        expect(resized).not.toBe(returned);
    });

    test("statuses, quit and fail are posted in order", async () => {
        const scope = new FakeScope();
        const connection = await openConnection(scope);
        connection.showStatus("Loading assets: 1/2 files");
        connection.cellPresenter().present(frameWithText(1, 1), "full");
        connection.quit();
        connection.fail(new Error("boom"));
        connection.fail("plain");
        expect(scope.posted.map(message => message.type)).toEqual(["status", "frame", "quit", "error", "error"]);
        expect(scope.posted[0]).toEqual({type: "status", text: "Loading assets: 1/2 files"});
        expect(scope.posted.slice(3)).toEqual([{type: "error", message: "boom"}, {type: "error", message: "plain"}]);
    });

    test("its UI host relies on the page's clipboard events and posts copy text, the text input state and pointer shapes", async () => {
        const scope = new FakeScope();
        const host = (await openConnection(scope)).uiHost();
        const caretRect = {x: 3, y: 1, width: 1, height: 1};
        host.clipboard!.setCopyText!("sel");
        host.textInput!.setActive({caretRect});
        host.textInput!.setActive(null);
        host.pointerShape("text");
        expect([host.clipboard!.nativeEvents, host.clipboard!.writeText, host.showsPointerShape]).toEqual([true, undefined, true]);
        expect(scope.posted).toEqual([
            {type: "clipboardText", text: "sel"},
            {type: "textInputState", caretRect},
            {type: "textInputState", caretRect: null},
            {type: "pointerShape", shape: "text"},
        ]);
        expect(scope.posted.every(isWorldToPageMessage)).toBe(true);
    });

    test("the platform's quit posts quit to the page", async () => {
        const scope = new FakeScope();
        const {platform} = await openConnection(scope);
        platform.quit();
        expect(scope.posted).toEqual([{type: "quit"}]);
    });

    test("a page quit request reaches each quit request listener, and a quit waits for what holds it before posting quit", async () => {
        const scope = new FakeScope();
        const {platform} = await openConnection(scope);
        let requests = 0;
        platform.onQuitRequested!(() => requests++);
        scope.send({type: "requestQuit"});
        let releaseSave = (): void => {};
        platform.holdQuitUntil!(() => new Promise<void>(resolve => {
            releaseSave = resolve;
        }));
        platform.quit();
        await nextTask();
        const postedWhileHeld = scope.posted.length;
        releaseSave();
        await nextTask();
        expect([requests, postedWhileHeld]).toEqual([1, 0]);
        expect(scope.posted).toEqual([{type: "quit"}]);
    });

    test("the platform's quit request answers and leave confirmations are posted to the page", async () => {
        const scope = new FakeScope();
        const {platform} = await openConnection(scope);
        platform.answerQuitRequest!("asking");
        platform.answerQuitRequest!("declined");
        platform.confirmLeaving!("confirm");
        platform.confirmLeaving!("allow");
        expect(scope.posted).toEqual([
            {type: "quitAnswer", answer: "asking"}, {type: "quitAnswer", answer: "declined"},
            {type: "leaveConfirmation", confirmation: "confirm"}, {type: "leaveConfirmation", confirmation: "allow"},
        ]);
        expect(scope.posted.every(isWorldToPageMessage)).toBe(true);
    });

    test("ready is posted once, however often it is reported, with no frame needed first", async () => {
        const scope = new FakeScope();
        const connection = await openConnection(scope);
        connection.reportReady();
        connection.cellPresenter().present(frameWithText(1, 1), "full");
        connection.reportReady();
        expect(scope.posted.map(message => message.type)).toEqual(["ready", "frame"]);
    });

    test("the presenter is backlogged while two frames wait for the page to present them", async () => {
        const scope = new FakeScope();
        const presenter = (await openConnection(scope)).cellPresenter();
        const frame = frameWithText(2, 1);
        expect(presenter.backlogged!()).toBe(false);
        presenter.present(frame, "full");
        expect(presenter.backlogged!()).toBe(false);
        presenter.present(frame, "changes");
        expect(presenter.backlogged!()).toBe(true);
        scope.send({type: "presented"});
        expect(presenter.backlogged!()).toBe(false);
        scope.send({type: "presented"});
        scope.send({type: "presented"});
        presenter.present(frame, "changes");
        presenter.present(frame, "changes");
        expect(presenter.backlogged!()).toBe(true);
    });

    test("the pixel presenter has the same backpressure: two unacknowledged frames, released by presented", async () => {
        const scope = new FakeScope();
        const presenter = (await openPixelConnection(scope)).pixelPresenter();
        const frame = pixelFrame(2, 1);
        expect(presenter.backlogged!()).toBe(false);
        presenter.present(frame);
        expect(presenter.backlogged!()).toBe(false);
        presenter.present(frame);
        expect(presenter.backlogged!()).toBe(true);
        scope.send({type: "presented"});
        expect(presenter.backlogged!()).toBe(false);
        scope.send({type: "presented"});
        scope.send({type: "presented"});
        presenter.present(frame);
        presenter.present(frame);
        expect(presenter.backlogged!()).toBe(true);
    });

    test("raster workers are the browser factory only in a cross-origin isolated worker", async () => {
        const plain = await openConnection(new FakeScope(fakeBrowserHost()));
        expect(plain.platform.workers).toBeUndefined();
        const isolated = await openConnection(new FakeScope(fakeBrowserHost({crossOriginIsolated: true, SharedArrayBuffer})));
        expect(isolated.platform.workers).toBeDefined();
        const noNestedWorkers = await openConnection(new FakeScope(fakeBrowserHost({crossOriginIsolated: true, SharedArrayBuffer, Worker: undefined})));
        expect(noNestedWorkers.platform.workers).toBeUndefined();
    });
});

class FrameProbeSystem extends System {
    public frames = 0;

    override systemGroup() {
        return CellRenderSystemGroup;
    }

    onUpdate() {
        this.frames++;
    }
}

describe("CellRenderSystemGroup on the page connection", () => {
    test("posts one frame per tick, skips ticks while two frames are unpresented and resumes after an ack", async () => {
        const scope = new FakeScope();
        const connection = await openConnection(scope);
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(new CellPresenterResource(connection.cellPresenter()));
        const root = world.getOrCreateSystem(RootSystemGroup);
        world.entityManager.addComponent(world.entityManager.createEntity("camera"), new Camera());
        const group = world.getOrCreateSystem(CellRenderSystemGroup);
        const probe = world.getOrCreateSystem(FrameProbeSystem);
        try {
            const frames = () => scope.posted.filter(message => message.type === "frame").length;
            expect(frames()).toBe(1);
            root.update();
            expect(frames()).toBe(2);
            const ticksBefore = probe.frames;
            root.update();
            root.update();
            expect(frames()).toBe(2);
            expect(probe.frames).toBe(ticksBefore);

            scope.send({type: "presented"});
            root.update();
            expect(frames()).toBe(3);
            expect(probe.frames).toBe(ticksBefore + 1);

            const last = scope.posted[scope.posted.length - 1];
            if (last.type !== "frame") throw new Error(`expected a frame, got ${last.type}`);
            expect([last.frame.width, last.frame.height]).toEqual([100, 30]);
            expect(last.frame.kind.every(kind => kind === CellKind.Background)).toBe(true);
        } finally {
            group.enabled = false;
        }
    });
});

class PixelFrameProbeSystem extends System {
    public frames = 0;

    override systemGroup() {
        return PixelRenderSystemGroup;
    }

    onUpdate() {
        this.frames++;
    }
}

describe("PixelRenderSystemGroup on the page connection", () => {
    test("posts one pixel frame of the page's size per tick, skips ticks while two are unpresented and resumes after an ack", async () => {
        const scope = new FakeScope();
        const connection = await openPixelConnection(scope);
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(new PixelPresenterResource(connection.pixelPresenter()));
        const root = world.getOrCreateSystem(RootSystemGroup);
        world.entityManager.addComponent(world.entityManager.createEntity("camera"), new Camera());
        const group = world.getOrCreateSystem(PixelRenderSystemGroup);
        const probe = world.getOrCreateSystem(PixelFrameProbeSystem);
        try {
            const frames = () => scope.posted.filter(message => message.type === "pixelFrame").length;
            expect(frames()).toBe(1);
            root.update();
            expect(frames()).toBe(2);
            const ticksBefore = probe.frames;
            root.update();
            root.update();
            expect(frames()).toBe(2);
            expect(probe.frames).toBe(ticksBefore);

            scope.send({type: "presented"});
            scope.send({type: "resize", surface: {kind: "pixels", widthPx: 96, heightPx: 48}});
            root.update();
            expect(frames()).toBe(3);
            expect(probe.frames).toBe(ticksBefore + 1);

            const last = scope.posted[scope.posted.length - 1];
            if (last.type !== "pixelFrame") throw new Error(`expected a pixel frame, got ${last.type}`);
            expect([last.frame.widthPx, last.frame.heightPx]).toEqual([96, 48]);
            expect(isWorldToPageMessage(last)).toBe(true);
            expect(scope.posted.some(message => message.type === "frame")).toBe(false);
        } finally {
            group.enabled = false;
        }
    });
});

describe("the gpu backend's plumbing", () => {
    test("the worker hands out the page's canvas, or says the page must be opened with ?backend=gpu", async () => {
        const withoutCanvas = await openPixelConnection();
        expect(() => withoutCanvas.gpuCanvas()).toThrow("a gpu world needs the page opened with ?backend=gpu");
        expect(withoutCanvas.renderBackend()).toBe("pixels");
        expect((await openConnection()).renderBackend()).toBe("cells");
        const canvas = offscreenCanvas();
        const scope = new FakeScope();
        const opening = PageConnection.open(scope, new MemoryFileSource());
        withOffscreenCanvasGlobal(() => scope.send({...PIXEL_INIT, canvas} as PageToWorldMessage));
        const connection = await opening;
        expect(connection.gpuCanvas()).toBe(canvas);
        expect(connection.renderBackend()).toBe("gpu");
        expect(connection.pixelPresenter().size()).toEqual(PIXEL_SURFACE);
    });

    test("only a gpu page's worker paces display frames with requestAnimationFrame; cell and pixel pages keep timers", async () => {
        let requestedFrames = 0;
        const animationFrames: MaybeAnimationFrameHost = {
            requestAnimationFrame: () => ++requestedFrames,
            cancelAnimationFrame: () => undefined,
        };
        const gpuScope = new FakeScope(animationFrames);
        const opening = PageConnection.open(gpuScope, new MemoryFileSource());
        withOffscreenCanvasGlobal(() => gpuScope.send({...PIXEL_INIT, canvas: offscreenCanvas()} as PageToWorldMessage));
        const stopGpuFrames = (await opening).platform.frameScheduler!.start(displayPacing(), () => undefined);
        stopGpuFrames();
        expect(requestedFrames).toBe(1);
        const pixelConnection = await openPixelConnection(new FakeScope(animationFrames));
        const stopPixelFrames = pixelConnection.platform.frameScheduler!.start(displayPacing(), () => undefined);
        stopPixelFrames();
        expect(requestedFrames).toBe(1);
    });

    test("a gpu world in a worker with requestAnimationFrame presents a capped render rate on display frames; without it, or on other pages, on timers", async () => {
        const animationFrames: MaybeAnimationFrameHost = {
            requestAnimationFrame: () => 1,
            cancelAnimationFrame: () => undefined,
        };
        const openGpuConnection = async (scope: FakeScope): Promise<PageConnection> => {
            const opening = PageConnection.open(scope, new MemoryFileSource());
            withOffscreenCanvasGlobal(() => scope.send({...PIXEL_INIT, canvas: offscreenCanvas()} as PageToWorldMessage));
            return await opening;
        };
        const pacingOfGpuWorld = (connection: PageConnection) => {
            const world = new World({platform: connection.platform});
            world.renderers.add(GPU_RENDERER);
            return world.loopTiming.pacing;
        };
        const gpuConnection = await openGpuConnection(new FakeScope(animationFrames));
        expect(gpuConnection.platform.frameScheduler!.cappedPacing).toBe(DISPLAY_CAPPED_PACING);
        expect(pacingOfGpuWorld(gpuConnection)).toEqual(displayPacing(DEFAULT_FRAME_INTERVAL_MS));
        const gpuWithoutAnimationFrames = await openGpuConnection(new FakeScope());
        expect(gpuWithoutAnimationFrames.platform.frameScheduler!.cappedPacing).toBeUndefined();
        expect(pacingOfGpuWorld(gpuWithoutAnimationFrames)).toEqual(intervalPacing(DEFAULT_FRAME_INTERVAL_MS));
        const pixelConnection = await openPixelConnection(new FakeScope(animationFrames));
        expect(pixelConnection.platform.frameScheduler!.cappedPacing).toBeUndefined();
    });

    test("a polled world's worker runs a display frame for each trigger; a free running one in its own worker keeps timers, even on a gpu page", async () => {
        let requestedFrames = 0;
        const animationFrames: MaybeAnimationFrameHost = {
            requestAnimationFrame: () => ++requestedFrames,
            cancelAnimationFrame: () => undefined,
        };
        const polledScope = new FakeScope(animationFrames);
        const polled = await openConnection(polledScope, new MemoryFileSource(), {...PIXEL_INIT, runMode: POLLED_ONCE});
        expect(polled.platform.frameScheduler!.cappedPacing).toBe(DISPLAY_CAPPED_PACING);
        const frames: number[] = [];
        const stopPolled = polled.platform.frameScheduler!.start(displayPacing(), frameTimeMs => frames.push(frameTimeMs));
        await nextTask();
        expect(frames).toEqual([]);
        polledScope.send({type: "trigger"});
        polledScope.send({type: "trigger"});
        await nextTask();
        expect(frames.length).toBe(1);
        stopPolled();
        const freeScope = new FakeScope(animationFrames);
        const opening = PageConnection.open(freeScope, new MemoryFileSource());
        withOffscreenCanvasGlobal(() => freeScope.send({...PIXEL_INIT, canvas: offscreenCanvas(), runMode: FREE_RUNNING} as PageToWorldMessage));
        const free = await opening;
        expect(free.platform.frameScheduler!.cappedPacing).toBeUndefined();
        free.platform.frameScheduler!.start(displayPacing(), () => undefined)();
        freeScope.send({type: "trigger"});
        expect(requestedFrames).toBe(0);
    });

    test("the worker posts a screen unit only when it changes", async () => {
        const scope = new FakeScope();
        const connection = await openPixelConnection(scope);
        connection.showScreenUnit(PIXELS_PER_SCREEN_UNIT_X, PIXELS_PER_SCREEN_UNIT_Y);
        connection.showScreenUnit(PIXELS_PER_SCREEN_UNIT_X, PIXELS_PER_SCREEN_UNIT_Y);
        connection.showScreenUnit(PIXELS_PER_SCREEN_UNIT_X / 2, PIXELS_PER_SCREEN_UNIT_Y / 2);
        expect(scope.posted).toEqual([
            {type: "screenUnit", pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y},
            {type: "screenUnit", pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT_X / 2, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT_Y / 2},
        ]);
        expect(scope.posted.every(isWorldToPageMessage)).toBe(true);
    });
});
