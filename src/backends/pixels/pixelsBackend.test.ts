import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {CellsRenderBackend, GpuRenderBackend, PixelsRenderBackend} from "../../engine/rendering/renderBackend";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {PixelPresenterResource} from "./pixelPresenterResource";
import {PixelRenderSystemGroup} from "./pixelRenderSystemGroup";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_PASS_LISTS, PIXELS_PASSES_WITHOUT_MESHES, PIXELS_STANDARD_PASSES} from "./pixelsStandardPasses";
import {PIXELS_WORLD_TEXT_PASSES} from "./textSpritePixelPassSystem";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";
import {PIXELS_SPRITE_PASSES} from "./2d/spritePixelPassSystem";
import {PIXELS_MESH_PASSES} from "./3d/meshPixelPassSystem";

const PRESENTER = new MemoryPixelPresenter();

function installed(passes: readonly RenderPassCtor[]): World {
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, PRESENTER, passes);
    return world;
}

describe("installPixelsBackend", () => {
    test("the standard passes are the pass lists in order, and the 2D and UI passes all but the mesh list", () => {
        expect(PIXELS_PASS_LISTS.flat()).toEqual([...PIXELS_STANDARD_PASSES]);
        expect(PIXELS_PASS_LISTS.filter(list => list !== PIXELS_MESH_PASSES).flat()).toEqual([...PIXELS_PASSES_WITHOUT_MESHES]);
    });

    test("inserts the presenter and only the pixels marker", () => {
        const world = installed([]);
        expect(PixelPresenterResource.presenterOf(world)).toBe(PRESENTER);
        expect([PixelsRenderBackend, CellsRenderBackend, GpuRenderBackend].map(marker => world.resources.tryGet(marker) !== undefined)).toEqual([true, false, false]);
    });

    test("creates the passes in the order given, which orders the passes no edge orders, and always the UI pass after the world passes", () => {
        for (const passes of [
            [...PIXELS_SPRITE_PASSES, ...PIXELS_WORLD_TEXT_PASSES, ...PIXELS_MESH_PASSES],
            [...PIXELS_MESH_PASSES, ...PIXELS_WORLD_TEXT_PASSES, ...PIXELS_SPRITE_PASSES],
            [...PIXELS_WORLD_TEXT_PASSES],
        ]) {
            const listed = [...passes, ...PIXELS_UI_PASSES];
            const created: Function[] = installed([...PIXELS_UI_PASSES, ...passes]).tryGetSystem(PixelRenderSystemGroup)!.systems.map(system => system.constructor);
            expect(created.filter(system => listed.some(pass => pass === system))).toEqual(listed);
        }
    });

    test("refuses a world that already renders through another backend and leaves it unchanged", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(new GpuRenderBackend());
        expect(() => installPixelsBackend(world, PRESENTER, PIXELS_SPRITE_PASSES)).toThrow("already renders through the gpu backend");
        expect([world.resources.tryGet(PixelPresenterResource), world.tryGetSystem(PixelRenderSystemGroup)]).toEqual([undefined, undefined]);
    });
});
