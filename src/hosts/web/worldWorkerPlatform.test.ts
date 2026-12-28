import {describe, expect, test} from "../../engine/testing/harness";
import {PageConnection} from "./worldWorkerPlatform";
import type {AnimationFrameHost} from "./animationFrameScheduler";
import {DISPLAY_CAPPED_PACING, displayPacing} from "../../engine/platform/framePacing";
import {isWorldToPageMessage} from "./worldWorkerProtocol";
import type {FrameMessage, InitMessage, PageToWorldMessage, PixelFrameMessage, SurfaceSize} from "./worldWorkerProtocol";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import {cellFrameBuffers} from "../../backends/cells/cellFrame";
import {inflate} from "../../engine/assets/image/inflate";
import {pixelFrameBuffers} from "../../backends/pixels/pixelFrame";
import {Input} from "../../engine/input/input";
import {
    CELL_SURFACE,
    FakeScope,
    frameWithText,
    INIT,
    nextTask,
    openConnection,
    openGpuConnection,
    PIXEL_INIT,
    PIXEL_SURFACE,
    pixelFrame,
    TYPED_X,
    UP_PRESSED,
    UP_RELEASED,
} from "./worldWorkerTestFixtures";
import {fakeBrowserHost} from "./browserWorkerTestFixtures";
import {offscreenCanvas} from "./offscreenCanvasTestFixtures";
import {FakeAnimationFrames} from "./testing/fakeAnimationFrames";
import {FREE_RUNNING, POLLED_ONCE} from "../../engine/tasks/runOptions";

const RESIZED_CELLS: SurfaceSize = {kind: "cells", columns: 80, rows: 20};
const RESIZED_PIXELS: SurfaceSize = {kind: "pixels", widthPx: 128, heightPx: 48};

interface Opened {
    readonly scope: FakeScope;
    readonly connection: PageConnection;
}

async function opened(init: InitMessage = INIT): Promise<Opened> {
    const scope = new FakeScope();
    return {scope, connection: await openConnection(scope, new MemoryFileSource(), init)};
}

describe("PageConnection (the world worker's platform)", () => {
    test("opens on init: the thread request, cores, files and inflate", async () => {
        const scope = new FakeScope(), files = new MemoryFileSource();
        let platform: PageConnection["platform"] | undefined;
        const opening = PageConnection.open(scope, files).then(connection => platform = connection.platform);
        scope.send({type: "inputEvents", events: [TYPED_X]});
        await nextTask();
        expect(platform).toBeUndefined();
        scope.send(INIT);
        await opening;
        expect([platform!.requestedRasterWorkers!(), platform!.hardwareConcurrency(), platform!.files === files, platform!.inflate === inflate]).toEqual([2, 6, true, true]);
    });

    test("input events reach the connected Input only while it is connected, in order, and invalid ones never", async () => {
        const {scope, connection} = await opened(), input = new Input();
        scope.send({type: "inputEvents", events: [TYPED_X]});
        const disconnect = connection.connectInput(input);
        scope.send({type: "inputEvents", events: [UP_PRESSED, TYPED_X]});
        scope.send({type: "inputEvents", events: [UP_RELEASED, {type: "pointerMove", x: Number.NaN}]} as unknown as PageToWorldMessage);
        disconnect();
        scope.send({type: "inputEvents", events: [UP_RELEASED]});
        input.beginFrame();
        expect(input.events).toEqual([UP_PRESSED, TYPED_X]);
    });

    test("each presenter has the page's surface size, follows resizes of its own kind and notifies until unsubscribed", async () => {
        const cells = await opened(), pixels = await opened(PIXEL_INIT);
        const cellPresenter = cells.connection.cellPresenter(), pixelPresenter = pixels.connection.pixelPresenter();
        let resizes = 0;
        const stops = [cellPresenter, pixelPresenter].map(presenter => presenter.onResize(() => resizes++));
        const sizes = () => [{kind: "cells", ...cellPresenter.size()}, pixelPresenter.size(), resizes];
        expect(sizes()).toEqual([CELL_SURFACE, PIXEL_SURFACE, 0]);
        for (const {scope} of [cells, pixels]) for (const surface of [RESIZED_CELLS, RESIZED_PIXELS]) scope.send({type: "resize", surface});
        expect(sizes()).toEqual([RESIZED_CELLS, RESIZED_PIXELS, 2]);
        for (const stop of stops) stop();
        for (const {scope} of [cells, pixels]) for (const surface of [CELL_SURFACE, PIXEL_SURFACE]) scope.send({type: "resize", surface});
        expect(sizes()).toEqual([CELL_SURFACE, PIXEL_SURFACE, 2]);
    });

    test("each presenter has the covered edges of the surface shown last, and notifies when only they change", async () => {
        const safeArea = {left: 0.07, top: 0, right: 0.055, bottom: 0.05}, turned = {...safeArea, left: safeArea.right, right: safeArea.left};
        const cells = await opened({...INIT, surface: {...CELL_SURFACE, safeArea}}), pixels = await opened({...PIXEL_INIT, surface: {...PIXEL_SURFACE, safeArea}});
        const presenters = [cells.connection.cellPresenter(), pixels.connection.pixelPresenter()];
        let resizes = 0;
        for (const presenter of presenters) presenter.onResize(() => resizes++);
        const covered = () => [...presenters.map(presenter => presenter.safeArea?.()), resizes];
        expect(covered()).toEqual([safeArea, safeArea, 0]);
        cells.scope.send({type: "resize", surface: {...CELL_SURFACE, safeArea: turned}});
        pixels.scope.send({type: "resize", surface: {...PIXEL_SURFACE, safeArea: turned}});
        expect(covered()).toEqual([turned, turned, 2]);
        cells.scope.send({type: "resize", surface: CELL_SURFACE});
        pixels.scope.send({type: "resize", surface: PIXEL_SURFACE});
        expect(covered()).toEqual([undefined, undefined, 4]);
    });

    test("asking for the other backend's presenter throws, naming both surfaces", async () => {
        const cells = (await opened()).connection, pixels = (await opened(PIXEL_INIT)).connection;
        expect(() => cells.pixelPresenter()).toThrow("The page shows a cells surface, so this world cannot present pixels: a pixels world needs the page opened with ?backend=pixels");
        expect(() => pixels.cellPresenter()).toThrow("The page shows a pixels surface, so this world cannot present cells: a cells world needs the page opened with ?backend=cells");
        expect([cells.cellPresenter() === cells.cellPresenter(), pixels.pixelPresenter() === pixels.pixelPresenter()]).toEqual([true, true]);
    });

    test("pagehide runs each exit callback once; a cancelled one never", async () => {
        const {scope, connection} = await opened(), exits: string[] = [];
        connection.platform.onExit(() => exits.push("kept"));
        connection.platform.onExit(() => exits.push("cancelled"))();
        scope.send({type: "exit"});
        scope.send({type: "exit"});
        expect(exits).toEqual(["kept"]);
    });

    test("data asset reloads reach each listener until it unsubscribes", async () => {
        const {scope, connection} = await opened(), received: (readonly string[])[] = [];
        const stop = connection.onReloadDataAssets(paths => received.push(paths));
        scope.send({type: "reloadDataAssets", paths: ["assets/config.asset.json"]});
        stop();
        scope.send({type: "reloadDataAssets", paths: ["assets/input.asset.json"]});
        expect(received).toEqual([["assets/config.asset.json"]]);
    });

    test("each presented frame is posted at once as its own copy, with every buffer transferred", async () => {
        const cells = await opened(), pixels = await opened(PIXEL_INIT), cellFrame = frameWithText(4, 2), image = pixelFrame(4, 2);
        cells.connection.cellPresenter().present(cellFrame, "full");
        pixels.connection.pixelPresenter().present(image);
        const [cellPost] = cells.scope.sent, [pixelPost] = pixels.scope.sent;
        expect([cellPost.message, pixelPost.message]).toEqual([{type: "frame", frame: cellFrame}, {type: "pixelFrame", frame: image}]);
        expect([cellPost.transfer, pixelPost.transfer]).toEqual([cellFrameBuffers((cellPost.message as FrameMessage).frame), pixelFrameBuffers((pixelPost.message as PixelFrameMessage).frame)]);
        expect([...cellFrameBuffers(cellFrame), ...pixelFrameBuffers(image)].some(buffer => cellPost.transfer.includes(buffer) || pixelPost.transfer.includes(buffer))).toBe(false);
    });

    test("a pixel buffer the page returns with presented carries the next frame of its size", async () => {
        const {scope, connection} = await opened(PIXEL_INIT), frame = pixelFrame(4, 2), returnedBuffer = new ArrayBuffer(frame.rgba.length);
        scope.send({type: "presented", returnedBuffer});
        connection.pixelPresenter().present(frame);
        expect(scope.sent[0].transfer[0]).toBe(returnedBuffer);
        expect(scope.posted).toEqual([{type: "pixelFrame", frame}]);
    });

    test("a presenter is backlogged while two frames wait for the page to present them", async () => {
        const cells = await opened(), pixels = await opened(PIXEL_INIT);
        const cellPresenter = cells.connection.cellPresenter(), pixelPresenter = pixels.connection.pixelPresenter();
        const cases = [
            {scope: cells.scope, presenter: cellPresenter, present: () => cellPresenter.present(frameWithText(2, 1), "changes")},
            {scope: pixels.scope, presenter: pixelPresenter, present: () => pixelPresenter.present(pixelFrame(2, 1))},
        ];
        for (const {scope, presenter, present} of cases) {
            const acknowledge = () => scope.send({type: "presented"});
            const backlogs = [present, present, acknowledge, acknowledge, acknowledge, present, present].map(act => {
                act();
                return presenter.backlogged!();
            });
            expect(backlogs).toEqual([false, true, false, false, false, false, true]);
        }
    });

    test("statuses, query parameters to forget, ready once, quit and failures are posted in order", async () => {
        const {scope, connection} = await opened();
        connection.showStatus("Loading assets: 1/2 files");
        connection.forgetQueryParameter("code");
        connection.reportReady();
        connection.reportReady();
        connection.quit();
        connection.fail(new Error("boom"));
        connection.fail("plain");
        expect(scope.posted).toEqual([{type: "status", text: "Loading assets: 1/2 files"}, {type: "forgetQueryParameter", name: "code"}, {type: "ready"}, {type: "quit"}, {type: "error", message: "boom"}, {type: "error", message: "plain"}]);
    });

    test("its UI host relies on the page's clipboard events and posts copy text, the text input state and pointer shapes", async () => {
        const {scope, connection} = await opened(), host = connection.uiHost(), caretRect = {x: 3, y: 1, width: 1, height: 1};
        host.clipboard!.setCopyText!("sel");
        void host.clipboard!.writeText!("now");
        host.textInput!.setActive({caretRect});
        host.textInput!.setActive(null);
        host.pointerShape("text");
        expect([host.clipboard!.nativeEvents, host.showsPointerShape]).toEqual([true, true]);
        expect(scope.posted).toEqual([{type: "clipboardText", text: "sel"}, {type: "writeClipboard", text: "now", copyId: 0}, {type: "textInputState", caretRect}, {type: "textInputState", caretRect: null}, {type: "pointerShape", shape: "text"}]);
        expect(scope.posted.every(isWorldToPageMessage)).toBe(true);
    });

    test("a page quit request reaches each quit request listener, whose answer is posted, and a quit waits for what holds it before posting quit", async () => {
        const {scope, connection: {platform}} = await opened();
        platform.onQuitRequested!(() => platform.answerQuitRequest!("asking"));
        platform.confirmLeaving!("confirm");
        scope.send({type: "requestQuit"});
        const beforeQuit = [{type: "leaveConfirmation", confirmation: "confirm"}, {type: "quitAnswer", answer: "asking"}];
        let releaseSave = (): void => {};
        platform.holdQuitUntil!(() => new Promise<void>(resolve => {
            releaseSave = resolve;
        }));
        platform.quit();
        await nextTask();
        expect(scope.posted).toEqual(beforeQuit);
        releaseSave();
        await nextTask();
        expect(scope.posted).toEqual([...beforeQuit, {type: "quit"}]);
        expect(scope.posted.every(isWorldToPageMessage)).toBe(true);
    });

    test("the page hears of a lost graphics device, which reloads it, once what holds a reload and then what holds a quit has settled", async () => {
        const {scope, connection} = await opened(), order: string[] = [];
        const holding = (name: string) => async (): Promise<void> => {
            await nextTask();
            order.push(name);
        };
        connection.platform.holdQuitUntil!(holding("quit"));
        connection.platform.holdReloadUntil!(holding("reload"));
        connection.reportGpuDeviceLost("gone");
        expect(scope.posted).toEqual([]);
        for (let task = 0; task < 4; task++) await nextTask();
        expect([order, scope.posted]).toEqual([["reload", "quit"], [{type: "gpuDeviceLost", message: "gone"}]]);
    });

    test("raster workers come from the browser only in a cross-origin isolated worker", async () => {
        const hosts = [fakeBrowserHost(), fakeBrowserHost({crossOriginIsolated: true, SharedArrayBuffer})];
        const connections = await Promise.all(hosts.map(host => openConnection(new FakeScope(host))));
        expect(connections.map(({platform}) => platform.workers !== undefined)).toEqual([false, true]);
    });
});

describe("the gpu backend's plumbing", () => {
    test("the worker hands out the page's canvas, or says the page must be opened with ?backend=gpu", async () => {
        const canvas = offscreenCanvas(), gpu = await openGpuConnection(new FakeScope(), canvas), pixels = (await opened(PIXEL_INIT)).connection, cells = (await opened()).connection;
        expect(() => pixels.gpuCanvas()).toThrow("a gpu world needs the page opened with ?backend=gpu");
        expect(gpu.gpuCanvas()).toBe(canvas);
        expect([cells, pixels, gpu].map(connection => connection.renderBackend())).toEqual(["cells", "pixels", "gpu"]);
        expect(gpu.pixelPresenter().size()).toEqual(PIXEL_SURFACE);
    });

    function animationFramesOf(host: AnimationFrameHost): AnimationFrameHost {
        return {requestAnimationFrame: callback => host.requestAnimationFrame(callback), cancelAnimationFrame: handle => host.cancelAnimationFrame(handle)};
    }

    test("only a gpu page's worker that runs on its own paces display frames, capped ones too, with requestAnimationFrame where it exists; others keep timers", async () => {
        const display = new FakeAnimationFrames(), scope = () => new FakeScope(animationFramesOf(display)), files = new MemoryFileSource();
        const cases: [connection: PageConnection, paced: boolean][] = [
            [await openGpuConnection(scope()), true],
            [await openGpuConnection(), false],
            [await openGpuConnection(scope(), offscreenCanvas(), {...PIXEL_INIT, runMode: FREE_RUNNING}), false],
            [await openConnection(scope(), files, PIXEL_INIT), false],
            [await openConnection(scope(), files, INIT), false],
        ];
        for (const [{platform: {frameScheduler}}, paced] of cases) {
            const stop = frameScheduler!.start(displayPacing(), () => undefined);
            expect([frameScheduler!.cappedPacing, display.waiting]).toEqual(paced ? [DISPLAY_CAPPED_PACING, 1] : [undefined, 0]);
            stop();
        }
    });

    test("a polled world's worker runs a display frame for each trigger", async () => {
        const {scope, connection: {platform: {frameScheduler}}} = await opened({...PIXEL_INIT, runMode: POLLED_ONCE});
        let frames = 0;
        const stop = frameScheduler!.start(displayPacing(), () => frames++);
        await nextTask();
        expect([frameScheduler!.cappedPacing, frames]).toEqual([DISPLAY_CAPPED_PACING, 0]);
        scope.send({type: "trigger"});
        scope.send({type: "trigger"});
        await nextTask();
        expect(frames).toBe(1);
        stop();
    });

    test("the worker posts a screen unit only when it changes", async () => {
        const {scope, connection} = await opened(PIXEL_INIT);
        connection.showScreenUnit(8, 16);
        connection.showScreenUnit(8, 16);
        connection.showScreenUnit(4, 16);
        expect(scope.posted).toEqual([{type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16}, {type: "screenUnit", pixelsPerScreenUnitX: 4, pixelsPerScreenUnitY: 16}]);
    });
});
