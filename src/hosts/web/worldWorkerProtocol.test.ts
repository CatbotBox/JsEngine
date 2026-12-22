import {describe, expect, test} from "../../engine/testing/harness";
import {isPageToWorldMessage, isSurfaceSize, isWorldToPageMessage} from "./worldWorkerProtocol";
import {
    DEFAULT_RENDER_BACKEND,
    FIXED_FRAMEBUFFER_LIMITS,
    FIXED_TERMINAL_LIMITS,
    fixedFramebufferSizeFromQuery,
    fixedTerminalSizeFromQuery,
    PIXEL_SCALE_LIMITS,
    pixelScaleFromQuery,
    renderBackendFromQuery,
    requestedRasterWorkersFromQuery,
} from "./pageQueryParameters";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";
import {NO_MODIFIERS, PointerKind} from "../../engine/input/inputEvent";
import type {InputEvent} from "../../engine/input/inputEvent";
import {PointerButton} from "../../engine/input/pointerButton";
import {
    CELL_SURFACE,
    FakeScope,
    frameWithText,
    INIT,
    JOIN_QUERY,
    NO_QUERY,
    openConnection,
    PIXEL_INIT,
    PIXEL_SURFACE,
    pixelFrame,
    TYPED_X,
    UP_PRESSED,
    UP_RELEASED,
} from "./worldWorkerTestFixtures";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";

describe("world worker protocol", () => {
    test("?threads= is a whole number of raster workers, anything else is no request", () => {
        expect(requestedRasterWorkersFromQuery("?threads=4")).toBe(4);
        expect(requestedRasterWorkersFromQuery("?threads=0")).toBe(0);
        expect(requestedRasterWorkersFromQuery("?a=1&threads=3")).toBe(3);
        expect(requestedRasterWorkersFromQuery("")).toBeUndefined();
        expect(requestedRasterWorkersFromQuery("?threads=")).toBeUndefined();
        expect(requestedRasterWorkersFromQuery("?threads=-1")).toBeUndefined();
        expect(requestedRasterWorkersFromQuery("?threads=2.5")).toBeUndefined();
        expect(requestedRasterWorkersFromQuery("?threads=many")).toBeUndefined();
    });

    test("?cols= and ?rows= fix each dimension given as a whole number in range; others fit the window", () => {
        expect(fixedTerminalSizeFromQuery("?cols=120&rows=40")).toEqual({columns: 120, rows: 40});
        expect(fixedTerminalSizeFromQuery("?threads=2&rows=30")).toEqual({rows: 30});
        expect(fixedTerminalSizeFromQuery("?cols=100")).toEqual({columns: 100});
        expect(fixedTerminalSizeFromQuery("")).toEqual({});
        expect(fixedTerminalSizeFromQuery("?cols=&rows=")).toEqual({});
        expect(fixedTerminalSizeFromQuery("?cols=80.5&rows=-3")).toEqual({});
        expect(fixedTerminalSizeFromQuery("?cols=wide&rows=1e2")).toEqual({});
        const {minColumns, minRows, max} = FIXED_TERMINAL_LIMITS;
        expect(fixedTerminalSizeFromQuery(`?cols=${minColumns}&rows=${minRows}`)).toEqual({columns: minColumns, rows: minRows});
        expect(fixedTerminalSizeFromQuery(`?cols=${minColumns - 1}&rows=${minRows - 1}`)).toEqual({});
        expect(fixedTerminalSizeFromQuery(`?cols=${max}&rows=${max + 1}`)).toEqual({columns: max});
    });

    test("?backend= picks cells or pixels; anything else is the cells default", () => {
        expect(DEFAULT_RENDER_BACKEND).toBe("cells");
        expect(renderBackendFromQuery("?backend=pixels")).toBe("pixels");
        expect(renderBackendFromQuery("?threads=2&backend=cells")).toBe("cells");
        expect(renderBackendFromQuery("?backend=%20pixels%20")).toBe("pixels");
        expect(renderBackendFromQuery("")).toBe("cells");
        expect(renderBackendFromQuery("?backend=")).toBe("cells");
        expect(renderBackendFromQuery("?backend=Pixels")).toBe("cells");
        expect(renderBackendFromQuery("?backend=webgl")).toBe("cells");
    });

    test("a page's own default backend applies when ?backend= names none", () => {
        expect(renderBackendFromQuery("", "pixels")).toBe("pixels");
        expect(renderBackendFromQuery("?backend=webgl", "pixels")).toBe("pixels");
        expect(renderBackendFromQuery("?backend=cells", "pixels")).toBe("cells");
        expect(renderBackendFromQuery("?backend=pixels", "pixels")).toBe("pixels");
    });

    test("?scale= is a whole number of device pixels per framebuffer pixel within its limits", () => {
        const {min, max} = PIXEL_SCALE_LIMITS;
        expect(pixelScaleFromQuery("?scale=3")).toBe(3);
        expect(pixelScaleFromQuery(`?backend=pixels&scale=${min}`)).toBe(min);
        expect(pixelScaleFromQuery(`?scale=${max}`)).toBe(max);
        expect(pixelScaleFromQuery(`?scale=${max + 1}`)).toBeUndefined();
        expect(pixelScaleFromQuery(`?scale=${min - 1}`)).toBeUndefined();
        expect(pixelScaleFromQuery("?scale=1.5")).toBeUndefined();
        expect(pixelScaleFromQuery("?scale=big")).toBeUndefined();
        expect(pixelScaleFromQuery("")).toBeUndefined();
    });

    test("?width= and ?height= fix each framebuffer side given in whole pixels within range; others fit the window", () => {
        const {minPx, maxPx} = FIXED_FRAMEBUFFER_LIMITS;
        expect(fixedFramebufferSizeFromQuery("?width=640&height=384")).toEqual({widthPx: 640, heightPx: 384});
        expect(fixedFramebufferSizeFromQuery("?backend=pixels&height=200")).toEqual({heightPx: 200});
        expect(fixedFramebufferSizeFromQuery("?width=320")).toEqual({widthPx: 320});
        expect(fixedFramebufferSizeFromQuery("")).toEqual({});
        expect(fixedFramebufferSizeFromQuery("?width=&height=")).toEqual({});
        expect(fixedFramebufferSizeFromQuery("?width=320.5&height=-200")).toEqual({});
        expect(fixedFramebufferSizeFromQuery(`?width=${minPx}&height=${maxPx}`)).toEqual({widthPx: minPx, heightPx: maxPx});
        expect(fixedFramebufferSizeFromQuery(`?width=${minPx - 1}&height=${maxPx + 1}`)).toEqual({});
        expect(fixedFramebufferSizeFromQuery("?cols=120&rows=40")).toEqual({});
    });

    test("each side only accepts the other side's message types", () => {
        const frame = frameWithText(2, 1);
        expect(isPageToWorldMessage({type: "init", surface: {kind: "cells", columns: 1, rows: 1}})).toBe(true);
        expect(isPageToWorldMessage({type: "presented"})).toBe(true);
        expect(isPageToWorldMessage({type: "presented", returnedBuffer: new ArrayBuffer(8)})).toBe(true);
        expect(isPageToWorldMessage({type: "presented", returnedBuffer: new Uint8ClampedArray(8)})).toBe(false);
        expect(isPageToWorldMessage({type: "presented", returnedBuffer: "pixels"})).toBe(false);
        expect(isPageToWorldMessage({type: "presented", returnedBuffer: null})).toBe(false);
        expect(isPageToWorldMessage({type: "frame", frame})).toBe(false);
        expect(isPageToWorldMessage({type: "pixelFrame", frame: pixelFrame(1, 1)})).toBe(false);
        expect(isPageToWorldMessage({type: "ready"})).toBe(false);
        expect(isWorldToPageMessage({type: "frame", frame})).toBe(true);
        expect(isWorldToPageMessage({type: "pixelFrame", frame: pixelFrame(1, 1)})).toBe(true);
        expect(isWorldToPageMessage({type: "status", text: "Loading"})).toBe(true);
        expect(isWorldToPageMessage({type: "ready"})).toBe(true);
        expect(isWorldToPageMessage({type: "gpuUnavailable", message: "no adapter"})).toBe(true);
        expect(isWorldToPageMessage({type: "gpuUnavailable"})).toBe(false);
        expect(isWorldToPageMessage({type: "inputEvents", events: []})).toBe(false);
        expect(isWorldToPageMessage(null)).toBe(false);
        expect(isWorldToPageMessage("frame")).toBe(false);
    });

    test("a data asset reload carries the project paths, each a string", () => {
        expect(isPageToWorldMessage({type: "reloadDataAssets", paths: ["assets/config.asset.json"]})).toBe(true);
        expect(isPageToWorldMessage({type: "reloadDataAssets", paths: []})).toBe(true);
        expect(isPageToWorldMessage({type: "reloadDataAssets"})).toBe(false);
        expect(isPageToWorldMessage({type: "reloadDataAssets", paths: "assets/config.asset.json"})).toBe(false);
        expect(isPageToWorldMessage({type: "reloadDataAssets", paths: [7]})).toBe(false);
        expect(isWorldToPageMessage({type: "reloadDataAssets", paths: []})).toBe(false);
    });

    test("init and resize carry a cells or pixels surface, each checked field by field", () => {
        expect(isSurfaceSize(CELL_SURFACE)).toBe(true);
        expect(isSurfaceSize(PIXEL_SURFACE)).toBe(true);
        expect(isSurfaceSize({kind: "cells", columns: 0, rows: 0})).toBe(true);
        expect(isSurfaceSize({kind: "cells", widthPx: 10, heightPx: 10})).toBe(false);
        expect(isSurfaceSize({kind: "pixels", columns: 10, rows: 10})).toBe(false);
        expect(isSurfaceSize({kind: "pixels", widthPx: 10.5, heightPx: 10})).toBe(false);
        expect(isSurfaceSize({kind: "pixels", widthPx: -1, heightPx: 10})).toBe(false);
        expect(isSurfaceSize({kind: "canvas", widthPx: 10, heightPx: 10})).toBe(false);
        expect(isSurfaceSize(null)).toBe(false);
        expect(isPageToWorldMessage(INIT)).toBe(true);
        expect(isPageToWorldMessage(PIXEL_INIT)).toBe(true);
        expect(isPageToWorldMessage({type: "resize", surface: PIXEL_SURFACE})).toBe(true);
        expect(isPageToWorldMessage({type: "init", columns: 100, rows: 30})).toBe(false);
        expect(isPageToWorldMessage({type: "resize", columns: 100, rows: 30})).toBe(false);
        expect(isPageToWorldMessage({type: "resize", surface: {kind: "pixels", widthPx: "64", heightPx: 32}})).toBe(false);
    });

    test("init may say how its host runs the world, free running or polled, and a polled world's host sends triggers", () => {
        expect(isPageToWorldMessage({...INIT, runMode: {kind: "freeRunning"}})).toBe(true);
        expect(isPageToWorldMessage({...INIT, runMode: {kind: "polled", repeat: "once"}})).toBe(true);
        expect(isPageToWorldMessage({...INIT, runMode: {kind: "polled", repeat: "untilRemoved"}})).toBe(true);
        expect(isPageToWorldMessage({...INIT, runMode: {kind: "polled"}})).toBe(false);
        expect(isPageToWorldMessage({...INIT, runMode: {kind: "synchronous", repeat: "once"}})).toBe(false);
        expect(isPageToWorldMessage({...INIT, runMode: "polled"})).toBe(false);
        expect(isPageToWorldMessage({type: "trigger"})).toBe(true);
        expect(isWorldToPageMessage({type: "trigger"})).toBe(false);
    });

    test("init may carry the page's query string, and the worker's page connection exposes it", async () => {
        expect(isPageToWorldMessage({...INIT, query: JOIN_QUERY})).toBe(true);
        expect(isPageToWorldMessage({...INIT, query: NO_QUERY})).toBe(true);
        expect(isPageToWorldMessage({...INIT, query: 7})).toBe(false);
        expect(isPageToWorldMessage({...INIT, query: null})).toBe(false);
        expect((await openConnection(new FakeScope(), new MemoryFileSource(), {...INIT, query: JOIN_QUERY})).query).toBe(JOIN_QUERY);
        expect((await openConnection()).query).toBe(NO_QUERY);
    });

    test("pixel frames are checked by isPixelFrame", () => {
        const frame = pixelFrame(2, 2);
        expect(isWorldToPageMessage({type: "pixelFrame"})).toBe(false);
        expect(isWorldToPageMessage({type: "pixelFrame", frame: {...frame, widthPx: 3}})).toBe(false);
        expect(isWorldToPageMessage({type: "pixelFrame", frame: {...frame, rgba: Array.from(frame.rgba)}})).toBe(false);
        expect(isWorldToPageMessage({type: "pixelFrame", frame: {...frame, pixelsPerScreenUnitX: 0}})).toBe(false);
        expect(isWorldToPageMessage({type: "pixelFrame", frame: frameWithText(2, 2)})).toBe(false);
        expect(isWorldToPageMessage({type: "frame", frame})).toBe(false);
    });

    test("the old ANSI output and written messages are gone", () => {
        expect(isWorldToPageMessage({type: "output", data: "\x1b[H"})).toBe(false);
        expect(isPageToWorldMessage({type: "written"})).toBe(false);
    });

    test("frames, statuses and errors are checked field by field", () => {
        const frame = frameWithText(3, 2);
        expect(isWorldToPageMessage({type: "frame"})).toBe(false);
        expect(isWorldToPageMessage({type: "frame", frame: {...frame, height: 3}})).toBe(false);
        expect(isWorldToPageMessage({type: "frame", frame: {...frame, kind: Array.from(frame.kind)}})).toBe(false);
        expect(isWorldToPageMessage({type: "status"})).toBe(false);
        expect(isWorldToPageMessage({type: "status", text: 7})).toBe(false);
        expect(isWorldToPageMessage({type: "error", message: "boom"})).toBe(true);
        expect(isWorldToPageMessage({type: "error"})).toBe(false);
    });

    test("copy text, the text input state and pointer shapes from the world are checked field by field", () => {
        const caretRect = {x: 2.5, y: 1, width: 1, height: 1};
        expect(isWorldToPageMessage({type: "clipboardText", text: "copied"})).toBe(true);
        expect(isWorldToPageMessage({type: "clipboardText", text: ""})).toBe(true);
        expect(isWorldToPageMessage({type: "clipboardText"})).toBe(false);
        expect(isWorldToPageMessage({type: "textInputState", caretRect})).toBe(true);
        expect(isWorldToPageMessage({type: "textInputState", caretRect: null})).toBe(true);
        expect(isWorldToPageMessage({type: "textInputState"})).toBe(false);
        expect(isWorldToPageMessage({type: "textInputState", caretRect: {...caretRect, x: Number.NaN}})).toBe(false);
        expect(isWorldToPageMessage({type: "textInputState", caretRect: {...caretRect, width: -1}})).toBe(false);
        expect(isWorldToPageMessage({type: "textInputState", caretRect: {x: 0, y: 0, width: 1}})).toBe(false);
        expect(["default", "text", "pointer", "resize", "columnResize", "rowResize"].every(shape => isWorldToPageMessage({type: "pointerShape", shape}))).toBe(true);
        expect(isWorldToPageMessage({type: "pointerShape", shape: "crosshair"})).toBe(false);
        expect(isWorldToPageMessage({type: "pointerShape"})).toBe(false);
        expect(isPageToWorldMessage({type: "clipboardText", text: "copied"})).toBe(false);
    });

    test("pasted text, cuts and compositions travel as validated input events", () => {
        const events: InputEvent[] = [{type: "paste", text: "p"}, {type: "clipboard", command: "cut"}, {type: "composition", text: "かな", caret: 1}];
        expect(isPageToWorldMessage({type: "inputEvents", events})).toBe(true);
        expect(isPageToWorldMessage({type: "inputEvents", events: [{type: "composition", text: "a", caret: 2}]})).toBe(false);
    });

    test("pointer events may say which kind of pointer sent them, and only a known kind passes", () => {
        const touchDown: InputEvent = {type: "pointerDown", button: PointerButton.Left, x: 1, y: 2, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};
        const penMove: InputEvent = {type: "pointerMove", x: 1, y: 2, pointerKind: PointerKind.Pen, ...NO_MODIFIERS};
        const mouseMove: InputEvent = {type: "pointerMove", x: 1, y: 2, ...NO_MODIFIERS};
        expect(isPageToWorldMessage({type: "inputEvents", events: [touchDown, penMove, mouseMove]})).toBe(true);
        expect(isPageToWorldMessage({type: "inputEvents", events: [{...mouseMove, pointerKind: "trackball"}]})).toBe(false);
    });

    test("input arrives as engine input events, each one validated; raw terminal bytes are gone", () => {
        expect(isPageToWorldMessage({type: "inputEvents", events: [UP_PRESSED, TYPED_X, UP_RELEASED]})).toBe(true);
        expect(isPageToWorldMessage({type: "inputEvents", events: []})).toBe(true);
        expect(isPageToWorldMessage({type: "inputEvents", events: [UP_PRESSED, {type: "keyDown", key: "up"}]})).toBe(false);
        expect(isPageToWorldMessage({type: "inputEvents", events: [{...UP_PRESSED, key: "hyper"}]})).toBe(false);
        expect(isPageToWorldMessage({type: "inputEvents", events: "keyDown"})).toBe(false);
        expect(isPageToWorldMessage({type: "inputEvents"})).toBe(false);
        expect(isPageToWorldMessage({type: "input", data: "\x1b[A"})).toBe(false);
    });
});

describe("the gpu backend's plumbing", () => {
    test("?backend=gpu is a backend of its own; the default stays cells", () => {
        expect(renderBackendFromQuery("?backend=gpu")).toBe("gpu");
        expect(renderBackendFromQuery("?backend=gpu", "pixels")).toBe("gpu");
        expect(renderBackendFromQuery("?backend=GPU")).toBe(DEFAULT_RENDER_BACKEND);
        expect(DEFAULT_RENDER_BACKEND).toBe("cells");
    });

    test("init may carry an OffscreenCanvas and nothing else in its place; screen units are positive finite scales", () => {
        expect(isPageToWorldMessage({...PIXEL_INIT, canvas: {}})).toBe(false);
        withOffscreenCanvasGlobal(() => {
            expect(isPageToWorldMessage({...PIXEL_INIT, canvas: offscreenCanvas()})).toBe(true);
            expect(isPageToWorldMessage({...PIXEL_INIT, canvas: {}})).toBe(false);
            expect(isPageToWorldMessage({...PIXEL_INIT, canvas: null})).toBe(false);
        });
        expect(isPageToWorldMessage(PIXEL_INIT)).toBe(true);
        expect(isWorldToPageMessage({type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16})).toBe(true);
        expect(isWorldToPageMessage({type: "screenUnit", pixelsPerScreenUnitX: 0, pixelsPerScreenUnitY: 16})).toBe(false);
        expect(isWorldToPageMessage({type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: Number.POSITIVE_INFINITY})).toBe(false);
        expect(isWorldToPageMessage({type: "screenUnit", pixelsPerScreenUnitX: "8", pixelsPerScreenUnitY: 16})).toBe(false);
        expect(isPageToWorldMessage({type: "screenUnit", pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16})).toBe(false);
    });
});
