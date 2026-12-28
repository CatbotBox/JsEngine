import {describe, expect, test} from "../../engine/testing/harness";
import {isPageToWorldMessage, isWorldToPageMessage} from "./worldWorkerProtocol";
import {
    FIXED_FRAMEBUFFER_LIMITS,
    FIXED_TERMINAL_LIMITS,
    fixedFramebufferSizeFromQuery,
    fixedTerminalSizeFromQuery,
    PIXEL_SCALE_LIMITS,
    pixelScaleFromQuery,
    renderBackendFromQuery,
    requestedRasterWorkersFromQuery,
} from "./pageQueryParameters";
import {CELL_SURFACE, frameWithText, INIT, JOIN_QUERY, openConnection, PIXEL_INIT, PIXEL_SURFACE, pixelFrame, TYPED_X, UP_PRESSED} from "./worldWorkerTestFixtures";
import {offscreenCanvas, withOffscreenCanvasGlobal} from "./offscreenCanvasTestFixtures";

describe("page query parameters", () => {
    const {min, max} = PIXEL_SCALE_LIMITS, {minColumns, minRows, max: maxCells} = FIXED_TERMINAL_LIMITS, {minPx, maxPx} = FIXED_FRAMEBUFFER_LIMITS;
    const CASES: [proves: string, read: (query: string) => unknown, parsed: Record<string, unknown>][] = [
        ["?threads= is a whole number of raster workers, anything else is no request", requestedRasterWorkersFromQuery,
            {"?threads=4": 4, "?a=1&threads=0": 0, "": undefined, "?threads=": undefined, "?threads=-1": undefined, "?threads=2.5": undefined, "?threads=many": undefined}],
        ["?cols= and ?rows= fix each dimension given as a whole number in range; others fit the window", fixedTerminalSizeFromQuery, {
            "?cols=120&rows=40": {columns: 120, rows: 40}, "?rows=30": {rows: 30}, "?cols=100": {columns: 100}, "": {}, "?cols=80.5&rows=1e2": {},
            [`?cols=${minColumns}&rows=${minRows}`]: {columns: minColumns, rows: minRows}, [`?cols=${minColumns - 1}&rows=${minRows - 1}`]: {}, [`?cols=${maxCells}&rows=${maxCells + 1}`]: {columns: maxCells},
        }],
        ["?width= and ?height= fix each framebuffer side given in whole pixels within range; others fit the window", fixedFramebufferSizeFromQuery, {
            "?width=640&height=384": {widthPx: 640, heightPx: 384}, "?height=200": {heightPx: 200}, "?cols=120&rows=40": {},
            [`?width=${minPx}&height=${maxPx}`]: {widthPx: minPx, heightPx: maxPx}, [`?width=${minPx - 1}&height=${maxPx + 1}`]: {},
        }],
        ["?scale= is a whole number of device pixels per framebuffer pixel within its limits", pixelScaleFromQuery,
            {"?scale=3": 3, [`?scale=${min}`]: min, [`?scale=${max}`]: max, [`?scale=${min - 1}`]: undefined, [`?scale=${max + 1}`]: undefined, "?scale=1.5": undefined, "": undefined}],
        ["?backend= picks a backend; anything else is the cells default", query => renderBackendFromQuery(query),
            {"?backend=cells": "cells", "?backend=%20pixels%20": "pixels", "?backend=gpu": "gpu", "": "cells", "?backend=GPU": "cells", "?backend=webgl": "cells"}],
        ["a page's own default backend applies when ?backend= names none", query => renderBackendFromQuery(query, "pixels"), {"": "pixels", "?backend=webgl": "pixels", "?backend=cells": "cells"}],
    ];
    for (const [proves, read, parsed] of CASES) {
        test(proves, () => {
            for (const [query, value] of Object.entries(parsed)) expect([query, read(query)]).toEqual([query, value]);
        });
    }
});

type Cases = readonly [proves: string, type: string, valid: readonly object[], invalid: readonly object[]][];

function checks(accepts: (message: unknown) => boolean, otherSideAccepts: (message: unknown) => boolean, cases: Cases): void {
    for (const [proves, type, valid, invalid] of cases) {
        test(proves, () => withOffscreenCanvasGlobal(() => {
            for (const fields of valid) expect([fields, accepts({type, ...fields}), otherSideAccepts({type, ...fields})]).toEqual([fields, true, false]);
            for (const fields of invalid) expect([fields, accepts({type, ...fields})]).toEqual([fields, false]);
        }));
    }
}

describe("messages from the page to the world", () => {
    checks(isPageToWorldMessage, isWorldToPageMessage, [
        ["init carries a surface", "init", [INIT, PIXEL_INIT, {surface: {...CELL_SURFACE, columns: 0, rows: 0}}],
            [{}, {columns: 100, rows: 30}, ...[null, {...PIXEL_SURFACE, kind: "cells"}, {...CELL_SURFACE, kind: "pixels"}, {...PIXEL_SURFACE, kind: "canvas"}].map(surface => ({surface}))]],
        ["resize carries a surface of whole sizes", "resize", [{surface: CELL_SURFACE}, {surface: PIXEL_SURFACE}],
            [{}, ...[10.5, -1, "64"].flatMap(size => [{...PIXEL_SURFACE, widthPx: size}, {...PIXEL_SURFACE, heightPx: size}, {...CELL_SURFACE, columns: size}, {...CELL_SURFACE, rows: size}]).map(surface => ({surface}))]],
        ["a surface may say which part of each edge is covered, as fractions that leave a part uncovered", "resize",
            [{left: 0, top: 0, right: 0, bottom: 0}, {left: 0.07, top: 0, right: 0.055, bottom: 0.05}, {left: 0.5, top: 0.99, right: 0.49, bottom: 0}]
                .flatMap(safeArea => [CELL_SURFACE, PIXEL_SURFACE].map(surface => ({surface: {...surface, safeArea}}))),
            [null, 0.1, {}, {left: 0, top: 0, right: 0}, ...[Number.NaN, Number.POSITIVE_INFINITY, -0.1, 1, "0.1", null].map(wrong => ({left: 0, top: 0, right: 0, bottom: wrong})), {left: 0.5, top: 0, right: 0.5, bottom: 0}, {left: 0, top: 0.8, right: 0, bottom: 0.3}]
                .map(safeArea => ({surface: {...PIXEL_SURFACE, safeArea}}))],
        ["init may carry an OffscreenCanvas and nothing else in its place", "init", [{...PIXEL_INIT, canvas: offscreenCanvas()}], [{...PIXEL_INIT, canvas: {}}, {...PIXEL_INIT, canvas: null}]],
        ["init may carry the key of the page's server", "init", [{...INIT, launchKey: "a-key"}], [{...INIT, launchKey: 7}, {...INIT, launchKey: null}]],
        ["init may carry the version of the asset list", "init", [{...INIT, assetListVersion: "a1"}], [{...INIT, assetListVersion: 7}, {...INIT, assetListVersion: null}]],
        ["init may carry the page's query string", "init", [{...INIT, query: JOIN_QUERY}, {...INIT, query: ""}], [{...INIT, query: 7}, {...INIT, query: null}]],
        ["init may say how its host runs the world, free running or polled", "init",
            [{kind: "freeRunning"}, {kind: "polled", repeat: "once"}, {kind: "polled", repeat: "untilRemoved"}].map(runMode => ({...INIT, runMode})),
            [{kind: "polled"}, {kind: "synchronous", repeat: "once"}, "polled", null].map(runMode => ({...INIT, runMode}))],
        ["input is a list of engine input events, each one validated", "inputEvents", [{events: [UP_PRESSED, TYPED_X]}, {events: []}], [{}, {events: "keyDown"}, {events: [UP_PRESSED, {...UP_PRESSED, key: "hyper"}]}]],
        ["presented may return an ArrayBuffer", "presented", [{}, {returnedBuffer: new ArrayBuffer(8)}], [{returnedBuffer: new Uint8ClampedArray(8)}, {returnedBuffer: null}]],
        ["a data asset reload carries the project paths, each a string", "reloadDataAssets", [{paths: ["assets/config.asset.json"]}, {paths: []}], [{}, {paths: "assets/config.asset.json"}, {paths: [7]}]],
        ["the answer to a copy says which one and whether it was written", "clipboardWritten", [{copyId: 0, written: true}, {copyId: 3, written: false}],
            [{}, {copyId: 0}, {written: true}, {copyId: -1, written: true}, {copyId: 0, written: "yes"}]],
        ["a new gpu canvas is an OffscreenCanvas", "gpuCanvas", [{canvas: offscreenCanvas()}], [{}, {canvas: {}}, {canvas: null}]],
        ["a polled world's host sends triggers", "trigger", [{}], []],
    ]);
});

describe("messages from the world to the page", () => {
    const frame = frameWithText(3, 2), image = pixelFrame(3, 2), caretRect = {x: 2.5, y: 1, width: 1, height: 1};
    checks(isWorldToPageMessage, isPageToWorldMessage, [
        ["cell frames are checked", "frame", [{frame}], [{}, {frame: {...frame, height: 3}}, {frame: image}]],
        ["pixel frames are checked", "pixelFrame", [{frame: image}], [{}, {frame: {...image, widthPx: 4}}, {frame}]],
        ["a status has text", "status", [{text: "Loading"}], [{}, {text: 7}]],
        ["copy text is text, also when empty", "clipboardText", [{text: "copied"}, {text: ""}], [{}]],
        ["a query parameter to forget has a name", "forgetQueryParameter", [{name: "code"}], [{}, {name: 7}]],
        ["text for the clipboard is text and numbers its copy", "writeClipboard", [{text: "copied", copyId: 0}], [{copyId: 0}, {text: 7, copyId: 0}, ...[undefined, -1, 0.5, "0"].map(copyId => ({text: "copied", copyId}))]],
        ["an error has a message", "error", [{message: "boom"}], [{}]],
        ["a WebGPU failure has a message", "gpuUnavailable", [{message: "no adapter"}], [{}]],
        ["the text input state is a caret rect or none", "textInputState", [{caretRect}, {caretRect: null}], [{}, ...[{...caretRect, x: Number.NaN}, {...caretRect, width: -1}, {...caretRect, height: undefined}].map(rect => ({caretRect: rect}))]],
        ["a pointer shape is a known one", "pointerShape", ["default", "text", "pointer", "resize", "columnResize", "rowResize"].map(shape => ({shape})), [{}, {shape: "crosshair"}]],
        ["a quit answer is a known one", "quitAnswer", ["asking", "quitting", "declined"].map(answer => ({answer})), [{}, {answer: "maybe"}]],
        ["a leave confirmation is a known one", "leaveConfirmation", ["confirm", "allow"].map(confirmation => ({confirmation})), [{}, {confirmation: "sometimes"}]],
        ["screen units are positive finite scales", "screenUnit", [{pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16}],
            [0, Number.POSITIVE_INFINITY, "8"].flatMap(wrong => [{pixelsPerScreenUnitX: wrong, pixelsPerScreenUnitY: 16}, {pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: wrong}])],
        ["ready needs no fields", "ready", [{}], []],
    ]);

    test("anything without a known type is no message", () => {
        for (const message of [null, "frame", {}, {type: "written"}]) expect([isWorldToPageMessage(message), isPageToWorldMessage(message)]).toEqual([false, false]);
    });
});

test("the worker's page connection has the asset list version the page sent, or none", async () => {
    expect([(await openConnection(undefined, undefined, {...INIT, assetListVersion: "a1"})).assetListVersionOrNone, (await openConnection()).assetListVersionOrNone]).toEqual(["a1", undefined]);
});

test("the worker's page connection has the query the page sent, or none", async () => {
    expect([(await openConnection(undefined, undefined, {...INIT, query: JOIN_QUERY})).query, (await openConnection()).query]).toEqual([JOIN_QUERY, ""]);
});
