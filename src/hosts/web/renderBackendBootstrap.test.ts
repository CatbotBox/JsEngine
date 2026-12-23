import {describe, expect, test} from "../../engine/testing/harness";
import {chooseRenderBackend, gpuFallbackWarning, pageDefaultRenderBackend, webGpuUsable} from "./renderBackendBootstrap";
import type {OffscreenTransferCanvas, WebGpuAdapter, WebGpuNavigator} from "./renderBackendBootstrap";

const TRANSFERABLE_CANVAS: OffscreenTransferCanvas = {transferControlToOffscreen: () => undefined};
const OLD_CANVAS: OffscreenTransferCanvas = {};

function fail(): never {
    throw new Error("blocked");
}

function navigatorWith(requestAdapter: () => Promise<WebGpuAdapter | null>): WebGpuNavigator {
    return {gpu: {requestAdapter}};
}

describe("chooseRenderBackend", () => {
    test("cells and pixels requests are taken as they are", () => {
        expect(chooseRenderBackend("cells", {gpuScript: true, webGpuUsable: true})).toEqual({backend: "cells"});
        expect(chooseRenderBackend("pixels", {gpuScript: false, webGpuUsable: false})).toEqual({backend: "pixels"});
    });

    test("gpu is chosen only when the page has a gpu script and WebGPU is usable; otherwise pixels, with a reason", () => {
        expect(chooseRenderBackend("gpu", {gpuScript: true, webGpuUsable: true})).toEqual({backend: "gpu"});
        const noScript = chooseRenderBackend("gpu", {gpuScript: false, webGpuUsable: true});
        const unusable = chooseRenderBackend("gpu", {gpuScript: true, webGpuUsable: false});
        expect([noScript.backend, unusable.backend]).toEqual(["pixels", "pixels"]);
        expect(noScript.fallbackReason).toBeDefined();
        expect(unusable.fallbackReason).toBeDefined();
        expect(noScript.fallbackReason).not.toBe(unusable.fallbackReason);
        expect(gpuFallbackWarning(unusable.fallbackReason!).includes("?backend=pixels")).toBe(true);
    });
});

describe("webGpuUsable", () => {
    const CASES: [proves: string, navigator: WebGpuNavigator, canvas: OffscreenTransferCanvas, usable: boolean][] = [
        ["an adapter and a canvas that transfers to an OffscreenCanvas are usable", navigatorWith(async () => ({})), TRANSFERABLE_CANVAS, true],
        ["a hardware adapter that says so is usable", navigatorWith(async () => ({info: {isFallbackAdapter: false}})), TRANSFERABLE_CANVAS, true],
        ["a software fallback adapter named in its info is not", navigatorWith(async () => ({info: {isFallbackAdapter: true}})), TRANSFERABLE_CANVAS, false],
        ["a software fallback adapter named on the adapter itself is not", navigatorWith(async () => ({isFallbackAdapter: true})), TRANSFERABLE_CANVAS, false],
        ["a browser without navigator.gpu is not", {}, TRANSFERABLE_CANVAS, false],
        ["a browser without an adapter is not", navigatorWith(async () => null), TRANSFERABLE_CANVAS, false],
        ["a canvas that does not transfer is not", navigatorWith(async () => ({})), OLD_CANVAS, false],
        ["an adapter request that throws is not, without an error", navigatorWith(fail), TRANSFERABLE_CANVAS, false],
        ["an adapter request that rejects is not, without an error", navigatorWith(async () => fail()), TRANSFERABLE_CANVAS, false],
        ["a navigator.gpu that throws is not, without an error", Object.defineProperty({}, "gpu", {get: fail}), TRANSFERABLE_CANVAS, false],
    ];
    for (const [proves, navigator, canvas, usable] of CASES) test(proves, async () => expect(await webGpuUsable(navigator, canvas)).toBe(usable));
});

describe("pageDefaultRenderBackend", () => {
    test("reads a known backend from the page element and ignores anything else", () => {
        const pageDeclaring = (defaultBackend?: string) => ({documentElement: {dataset: {defaultBackend}}});
        expect(pageDefaultRenderBackend(pageDeclaring("pixels"))).toBe("pixels");
        expect(pageDefaultRenderBackend(pageDeclaring("vector"))).toBeUndefined();
        expect(pageDefaultRenderBackend(pageDeclaring())).toBeUndefined();
    });
});
