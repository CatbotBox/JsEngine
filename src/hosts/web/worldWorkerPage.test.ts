import {describe, expect, test} from "../../engine/testing/harness";
import {STOPPED_STATUS, startingStatus, surfaceMismatchMessage} from "./worldWorkerPage";
import type {WorldDisplay} from "./worldDisplay";
import {isPageToWorldMessage} from "./worldWorkerProtocol";
import type {CellSurfaceSize, WorldToPageMessage} from "./worldWorkerProtocol";
import {CELL_SURFACE, FIRST_RED, frameWithText, JOIN_QUERY, LETTER_A, nextTask, PIXEL_SURFACE, pixelFrame, TYPED_X, UP_PRESSED, UP_RELEASED} from "./worldWorkerTestFixtures";
import {withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";
import {connectedPage, FakeCellDisplay, FakeGpuDisplay, FakePixelDisplay, PAGE_NAME, STATUS_HIDDEN} from "./testing/fakeWorldWorker";

const RESIZED: CellSurfaceSize = {kind: "cells", columns: 90, rows: 20};
const ASSET_PATHS = ["assets/config.asset.json"];

describe("connectWorldWorker (the page's end)", () => {
    test("shows that it is starting, then sends init with the display's size, resizes and pagehide", () => {
        const {display, worker, page} = connectedPage({requestedRasterWorkers: 3, query: JOIN_QUERY});
        expect(display.shown).toEqual([startingStatus(PAGE_NAME)]);
        display.resize(RESIZED);
        page.exit();
        expect(worker.posted).toEqual([{type: "init", surface: CELL_SURFACE, requestedRasterWorkers: 3, query: JOIN_QUERY}, {type: "resize", surface: RESIZED}, {type: "exit"}]);
        expect([worker.transfers[0], "canvas" in worker.posted[0]]).toEqual([[], false]);
    });

    test("the key of the page's server goes with init and nothing else", () => {
        const {display, worker} = connectedPage({launchKeyOrNone: "a-key"});
        display.resize(RESIZED);
        expect(worker.posted.map(message => "launchKey" in message ? message.launchKey : undefined)).toEqual(["a-key", undefined]);
    });

    test("the asset list's version goes with init, or nothing in its place", () => {
        const versioned = connectedPage({assetListVersionOrNone: "a1"}).worker.posted[0], plain = connectedPage().worker.posted[0];
        expect(versioned).toEqual({type: "init", surface: CELL_SURFACE, requestedRasterWorkers: undefined, query: undefined, assetListVersion: "a1"});
        expect("assetListVersion" in plain).toBe(false);
    });

    test("a gpu display transfers its canvas in init and receives screen units", () => {
        const {display, worker} = connectedPage({}, new FakeGpuDisplay());
        expect([worker.posted[0], worker.transfers[0]]).toEqual([{type: "init", surface: PIXEL_SURFACE, requestedRasterWorkers: undefined, query: undefined, canvas: display.canvas}, [display.canvas]]);
        expect(withOffscreenCanvasGlobal(() => isPageToWorldMessage(worker.posted[0]))).toBe(true);
        worker.emit({type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16});
        expect(display.screenUnits).toEqual([[8, 16]]);
    });

    test("a gpu display hands the world a new canvas whenever it asks for one", () => {
        const {display, worker} = connectedPage({}, new FakeGpuDisplay()), first = display.canvas;
        worker.emit({type: "newGpuCanvas"});
        expect(display.canvas === first).toBe(false);
        expect([worker.postedOf("gpuCanvas"), worker.transfers.at(-1)]).toEqual([[{type: "gpuCanvas", canvas: display.canvas}], [display.canvas]]);
    });

    test("input events of one task go out as one message when the task ends", async () => {
        const {worker, page} = connectedPage();
        page.input.enqueue(UP_PRESSED);
        page.input.enqueue(TYPED_X);
        expect(worker.postedOf("inputEvents")).toEqual([]);
        await nextTask();
        page.input.enqueue(UP_RELEASED);
        await nextTask();
        expect(worker.postedOf("inputEvents")).toEqual([{type: "inputEvents", events: [UP_PRESSED, TYPED_X]}, {type: "inputEvents", events: [UP_RELEASED]}]);
    });

    test("each frame is acknowledged once the display has presented it, a pixel frame by returning its buffer; malformed frames are ignored", () => {
        const cells = connectedPage(), cellFrames = [frameWithText(3, 2), frameWithText(3, 2, LETTER_A + 1)];
        for (const frame of [...cellFrames, {...cellFrames[0], width: 4}]) cells.worker.emit({type: "frame", frame});
        const pixels = connectedPage({}, new FakePixelDisplay()), pixelFrames = [pixelFrame(2, 1), pixelFrame(2, 1, FIRST_RED + 1)];
        for (const frame of [...pixelFrames, {...pixelFrames[0], heightPx: 2}]) pixels.worker.emit({type: "pixelFrame", frame});
        expect([cells.display.frames, pixels.display.frames]).toEqual([cellFrames, pixelFrames]);
        expect([...cells.worker.postedOf("presented"), ...pixels.worker.postedOf("presented")]).toEqual([]);
        cells.display.presentAll();
        pixels.display.presentAll();
        const buffers = pixelFrames.map(frame => frame.rgba.buffer as ArrayBuffer);
        expect(cells.worker.postedOf("presented")).toEqual([{type: "presented"}, {type: "presented"}]);
        expect(pixels.worker.postedOf("presented")).toEqual(buffers.map(returnedBuffer => ({type: "presented", returnedBuffer})));
        expect(pixels.worker.transfers.slice(1)).toEqual(buffers.map(buffer => [buffer]));
    });

    test("frames or screen units of another backend are an error that names both and ends the worker", () => {
        const cellFrame: WorldToPageMessage = {type: "frame", frame: frameWithText(2, 1)}, pixels: WorldToPageMessage = {type: "pixelFrame", frame: pixelFrame(2, 1)};
        const screenUnit: WorldToPageMessage = {type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16};
        const cases: [display: WorldDisplay & {readonly shown: string[]}, message: WorldToPageMessage, sent: "cells" | "pixels" | "gpu", shown: "cells" | "pixels" | "gpu"][] = [
            [new FakeCellDisplay(), pixels, "pixels", "cells"],
            [new FakePixelDisplay(), cellFrame, "cells", "pixels"],
            [new FakePixelDisplay(), screenUnit, "gpu", "pixels"],
            [new FakeGpuDisplay(), pixels, "pixels", "gpu"],
        ];
        for (const [display, message, sent, shown] of cases) {
            const {worker} = connectedPage({}, display);
            worker.emit(message);
            expect([display.shown.at(-1), worker.terminated]).toEqual([`error: ${surfaceMismatchMessage(PAGE_NAME, sent, shown)}`, true]);
        }
        expect(surfaceMismatchMessage(PAGE_NAME, "cells", "pixels")).toBe("the demo sent cells frames, but this page shows pixels");
    });

    test("a query parameter the world is done with is forgotten by the page", () => {
        const forgotten: string[] = [], {worker} = connectedPage({onForgetQueryParameter: name => forgotten.push(name)});
        worker.emit({type: "forgetQueryParameter", name: "code"});
        expect(forgotten).toEqual(["code"]);
    });

    test("quit says it stopped, runs onQuit once, terminates the worker and forwards nothing more either way", async () => {
        const shownAtQuit: (string | undefined)[] = [], {display, worker, page} = connectedPage({onQuit: () => shownAtQuit.push(display.shown.at(-1))});
        worker.emit({type: "status", text: "Loading assets: 3/9 files"});
        worker.emit({type: "frame", frame: frameWithText(2, 1)});
        worker.emit({type: "quit"});
        worker.emit({type: "quit"});
        expect([worker.terminated, display.resizeListeners.size, shownAtQuit]).toEqual([true, 0, [STOPPED_STATUS]]);
        display.presentAll();
        page.exit();
        page.input.enqueue(UP_PRESSED);
        await nextTask();
        worker.emit({type: "frame", frame: frameWithText(2, 1)});
        worker.emit({type: "status", text: "late"});
        expect([worker.posted.length, display.frames.length]).toEqual([1, 1]);
        expect(display.shown).toEqual([startingStatus(PAGE_NAME), "Loading assets: 3/9 files", STOPPED_STATUS]);
    });

    test("data asset reloads and quit requests are posted while the worker runs; an empty reload posts nothing and a closed page cannot deliver", () => {
        const {worker, page} = connectedPage();
        expect([page.reloadDataAssets(ASSET_PATHS), page.reloadDataAssets([]), page.requestQuit()]).toEqual([true, true, true]);
        worker.emit({type: "quit"});
        expect([page.reloadDataAssets(ASSET_PATHS), page.requestQuit()]).toEqual([false, false]);
        expect(worker.posted.slice(1)).toEqual([{type: "reloadDataAssets", paths: ASSET_PATHS}, {type: "requestQuit"}]);
    });

    test("copy text, the text input state and pointer shapes reach the page's UI host; ending the worker resets all three", () => {
        const calls: unknown[] = [], caretRect = {x: 4, y: 2, width: 1, height: 1};
        const writeClipboardText = async (text: string): Promise<boolean> => calls.push(["clipboard", text]) > 0;
        const {worker} = connectedPage({uiHost: {setCopyText: text => calls.push(["copy", text]), writeClipboardText, setTextInput: rect => calls.push(["caret", rect]), setPointerShape: shape => calls.push(["shape", shape])}});
        worker.emit({type: "clipboardText", text: "sel"});
        worker.emit({type: "writeClipboard", text: "now", copyId: 0});
        worker.emit({type: "textInputState", caretRect});
        worker.emit({type: "pointerShape", shape: "pointer"});
        worker.emit({type: "quit"});
        expect(calls).toEqual([["copy", "sel"], ["clipboard", "now"], ["caret", caretRect], ["shape", "pointer"], ["caret", null], ["copy", ""], ["shape", "default"]]);
    });

    test("quit answers and leave confirmations from the world reach their listeners until the page closes", () => {
        const {worker, page} = connectedPage(), heard: string[] = [];
        page.onQuitAnswer(answer => heard.push(`answer ${answer}`));
        page.onLeaveConfirmation(confirmation => heard.push(`leaving ${confirmation}`));
        worker.emit({type: "quitAnswer", answer: "asking"});
        worker.emit({type: "leaveConfirmation", confirmation: "confirm"});
        worker.emit({type: "quit"});
        worker.emit({type: "quitAnswer", answer: "declined"});
        expect(heard).toEqual(["answer asking", "leaving confirm"]);
    });

    test("ready hides the starting status and runs onReady without waiting for a frame; frames do not, and a closed page ignores it", () => {
        let readies = 0;
        const {display, worker} = connectedPage({onReady: () => readies++});
        worker.emit({type: "ready"});
        expect([readies, display.shown]).toEqual([1, [startingStatus(PAGE_NAME), STATUS_HIDDEN]]);
        worker.emit({type: "frame", frame: frameWithText(2, 1)});
        worker.emit({type: "quit"});
        worker.emit({type: "ready"});
        expect(readies).toBe(1);
    });

    test("a startup failure is shown as an error and ends the worker without running onQuit; an uncaught error is shown", () => {
        let quits = 0;
        const {display, worker} = connectedPage({onQuit: () => quits++});
        worker.dispatch("error", {message: "kaboom"});
        expect(worker.terminated).toBe(false);
        worker.emit({type: "error", message: "manifest missing"});
        expect(display.shown.slice(1)).toEqual(["error: Error in the demo: kaboom", "error: Could not start the demo: manifest missing"]);
        expect([worker.terminated, quits]).toEqual([true, 0]);
    });

    test("an error without a message is a script that could not be loaded, unless the worker was already heard", () => {
        const silent = connectedPage(), heard = connectedPage();
        silent.worker.dispatch("error", {});
        heard.worker.emit({type: "status", text: "Loading"});
        heard.worker.dispatch("error", {});
        expect([silent, heard].map(({display}) => display.shown.at(-1))).toEqual(["error: The game could not be loaded. Reload the page.", "error: Error in the demo: the world worker failed"]);
    });
});
