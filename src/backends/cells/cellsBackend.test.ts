import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {activeRenderBackend, CellsRenderBackend, GpuRenderBackend, PixelsRenderBackend} from "../../engine/rendering/renderBackend";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {CellPresenterResource} from "./cellPresenterResource";
import {CellRenderSystemGroup} from "./cellRenderSystemGroup";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_PASS_LISTS, CELLS_STANDARD_PASSES} from "./cellsStandardPasses";
import {FrameKeeper} from "./testing/frameKeeper";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";
import {CELLS_SPRITE_PASSES} from "./2d/spriteCellPassSystem";
import {CELLS_WORLD_TEXT_PASSES} from "./2d/textSpriteCellPassSystem";
import {CELLS_MESH_PASSES} from "./3d/meshCellPassSystem";

const PRESENTER = new FrameKeeper(80, 24);

function installed(passes: readonly RenderPassCtor[]): World {
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, PRESENTER, passes);
    return world;
}

describe("installCellsBackend", () => {
    test("inserts the presenter and only the cells marker, and the standard passes are the pass lists in order", () => {
        const world = installed([]);
        expect(CellPresenterResource.presenterOf(world)).toBe(PRESENTER);
        expect([CellsRenderBackend, PixelsRenderBackend, GpuRenderBackend].map(marker => world.resources.tryGet(marker) !== undefined)).toEqual([true, false, false]);
        expect(CELLS_PASS_LISTS.flat()).toEqual([...CELLS_STANDARD_PASSES]);
    });

    test("creates the passes in the order given, which orders the passes no edge orders", () => {
        for (const passes of [
            [...CELLS_SPRITE_PASSES, ...CELLS_WORLD_TEXT_PASSES, ...CELLS_MESH_PASSES, ...CELLS_UI_PASSES],
            [...CELLS_MESH_PASSES, ...CELLS_WORLD_TEXT_PASSES, ...CELLS_SPRITE_PASSES, ...CELLS_UI_PASSES],
        ]) {
            const created: Function[] = installed(passes).tryGetSystem(CellRenderSystemGroup)!.systems.map(system => system.constructor);
            expect(created.filter(system => passes.some(pass => pass === system))).toEqual(passes);
        }
    });

    test("refuses a world that already renders through another backend and leaves it unchanged", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(new PixelsRenderBackend());
        expect(() => installCellsBackend(world, PRESENTER, CELLS_SPRITE_PASSES)).toThrow("already renders through the pixels backend");
        expect([world.resources.tryGet(CellPresenterResource), world.tryGetSystem(CellRenderSystemGroup), activeRenderBackend(world)]).toEqual([undefined, undefined, "pixels"]);
    });
});
