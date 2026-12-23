import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {activeRenderBackend, isRenderBackendKind, RENDER_BACKEND_KINDS, RENDER_BACKEND_MARKERS} from "./renderBackend";

describe("activeRenderBackend", () => {
    test("names the backend whose marker the world holds, and none before it is inserted or after it is removed", () => {
        for (const kind of RENDER_BACKEND_KINDS) {
            const world = new World({platform: new MemoryPlatform()});
            const activeKinds = [activeRenderBackend(world)];
            world.resources.insert(new RENDER_BACKEND_MARKERS[kind]());
            activeKinds.push(activeRenderBackend(world));
            world.resources.remove(RENDER_BACKEND_MARKERS[kind]);
            activeKinds.push(activeRenderBackend(world));
            expect(activeKinds).toEqual([undefined, kind, undefined]);
        }
    });
});

describe("isRenderBackendKind", () => {
    test("accepts exactly the three backend names", () => {
        expect(RENDER_BACKEND_KINDS.every(kind => isRenderBackendKind(kind))).toBe(true);
        expect(isRenderBackendKind("Pixels")).toBe(false);
        expect(isRenderBackendKind("webgl")).toBe(false);
        expect(isRenderBackendKind(undefined)).toBe(false);
    });
});
