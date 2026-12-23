import {describe, expect, test} from "../../engine/testing/harness";
import {renderBackendMatches, requestedRenderBackend} from "./pageBackend";

describe("requestedRenderBackend", () => {
    test("is undefined without a known backend query", () => {
        expect(requestedRenderBackend("index.html")).toBeUndefined();
        expect(requestedRenderBackend("index.html?pixelScale=2")).toBeUndefined();
        expect(requestedRenderBackend("index.html?backend=vulkan")).toBeUndefined();
    });
});

describe("renderBackendMatches", () => {
    test("fails a gpu request that rendered with the fallback", () => {
        expect(renderBackendMatches("gpu", "pixels")).toBe(false);
        expect(renderBackendMatches("gpu", undefined)).toBe(false);
    });

    test("passes the requested backend, or any backend when none was requested", () => {
        expect(renderBackendMatches("gpu", "gpu")).toBe(true);
        expect(renderBackendMatches(undefined, "pixels")).toBe(true);
    });
});
