import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {System, SystemCtor} from "../../engine/core/system";
import {SystemGroup} from "../../engine/core/systemGroup";
import {activeRenderBackend, CellsRenderBackend, GpuRenderBackend, PixelsRenderBackend} from "../../engine/rendering/renderBackend";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {PixelPresenterResource} from "../pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../pixels/pixelRenderSystemGroup";
import {installGpuBackend} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {GPU_MESH_PASSES} from "./gpuMeshPasses";
import {PIXELS_UI_LINES_PASSES} from "../pixels/pixelsUiLinesPasses";
import {PIXELS_UI_TOGGLE_PASSES} from "../pixels/pixelsUiTogglePasses";
import {UiCheckboxSystem} from "../../engine/ui/checkbox/uiCheckboxSystem";
import {UiDrawListSystem} from "../../engine/ui/node/uiDrawListSystem";
import {UiLayoutSystem} from "../../engine/ui/node/uiLayoutSystem";
import {TextSpritePixelPassSystem} from "../pixels/textSpritePixelPassSystem";
import {UiLinesPixelPassSystem} from "../pixels/uiLinesPixelPassSystem";
import {UiPixelPassSystem} from "../pixels/uiPixelPassSystem";
import {UiPixelScaleSnappingSystem} from "../pixels/uiPixelScaleSnappingSystem";
import {GPU_UI_PASSES} from "./gpuUiPasses";
import {GPU_UI_WORLD_VIEW_PASSES} from "./gpuUiWorldViewPasses";
import {GPU_WORLD_TEXT_PASSES} from "./gpuWorldTextPasses";
import {UiWorldViewGpuPassSystem} from "./uiWorldViewGpuPassSystem";
import {UiGpuPassSystem} from "./ui/uiGpuPassSystem";
import {GPU_PASS_LISTS, GPU_STANDARD_PASSES} from "./gpuStandardPasses";
import {GPU_SPRITE_PASSES} from "./2d/gpuSpritePasses";
import {ConsoleRecorder} from "./testing/consoleRecorder";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const SIZE = {widthPx: 64, heightPx: 48};

const recorders: ConsoleRecorder[] = [];

afterEach(() => {
    for (const recorder of recorders.splice(0)) recorder.detach();
});

function ignore(): void {
}

function newWorld(): World {
    recorders.push(new ConsoleRecorder());
    return new World({platform: new MemoryPlatform()});
}

function fakeGpu(): GpuDeviceResource {
    const device = new FakeGpuDevice();
    const canvas = new FakeCanvas();
    return new GpuDeviceResource(device, new GpuFrame(device, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT));
}

function updateOrderWithin(group: SystemGroup): System[] {
    return group.systems.flatMap(system => system instanceof SystemGroup ? updateOrderWithin(system) : [system]);
}

function passOrder(world: World, passes: readonly RenderPassCtor[]): Function[] {
    const isListed = (system: System) => passes.some(pass => system instanceof pass);
    return updateOrderWithin(world.tryGetSystem(PixelRenderSystemGroup)!).filter(isListed).map(system => system.constructor);
}

describe("installGpuBackend", () => {
    test("the standard passes are the pass lists in order: the gpu mesh and sprite passes, the world text pass drawing into the overlay, the gpu UI and world view passes, then the pixels lines and toggle passes", () => {
        expect(GPU_PASS_LISTS.flat()).toEqual([...GPU_STANDARD_PASSES]);
        expect(GPU_PASS_LISTS).toEqual([GPU_MESH_PASSES, GPU_SPRITE_PASSES, GPU_WORLD_TEXT_PASSES, GPU_UI_PASSES, GPU_UI_WORLD_VIEW_PASSES, PIXELS_UI_LINES_PASSES, PIXELS_UI_TOGGLE_PASSES]);
    });

    test("the UI passes follow the 2D passes: the gpu UI pass draws the UI, the world view pass shows and hides the views it places, then come the lines and the toggle painter, and no pixels UI pass nor the pixels world text pass ordered before it", () => {
        expect([GPU_STANDARD_PASSES.includes(UiPixelPassSystem), GPU_STANDARD_PASSES.includes(TextSpritePixelPassSystem)]).toEqual([false, false]);
        expect(GPU_STANDARD_PASSES.slice(-4)).toEqual([UiGpuPassSystem, UiWorldViewGpuPassSystem, UiLinesPixelPassSystem, UiCheckboxSystem]);
    });

    test("the gpu UI pass brings the UI's scale snapping, layout and draw list systems", () => {
        const world = newWorld();
        const gpu = fakeGpu();
        installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), GPU_UI_PASSES);
        const uiSystems: readonly SystemCtor<System>[] = [UiPixelScaleSnappingSystem, UiLayoutSystem, UiDrawListSystem];
        expect(uiSystems.map(system => world.tryGetSystem(system) !== undefined)).toEqual([true, true, true]);
    });

    test("inserts the device, the presenter and only the gpu marker, although its world text pass is a pixel system", () => {
        const world = newWorld();
        const gpu = fakeGpu();
        const presenter = new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore);
        installGpuBackend(world, gpu, presenter, [...GPU_MESH_PASSES, ...GPU_SPRITE_PASSES, ...GPU_WORLD_TEXT_PASSES, ...GPU_UI_PASSES]);
        expect(GpuDeviceResource.deviceOf(world)).toBe(gpu);
        expect(PixelPresenterResource.presenterOf(world)).toBe(presenter);
        expect(world.resources.tryGet(GpuRenderBackend)).toBeDefined();
        expect(world.resources.tryGet(PixelsRenderBackend)).toBeUndefined();
        expect(world.resources.tryGet(CellsRenderBackend)).toBeUndefined();
        expect(activeRenderBackend(world)).toBe("gpu");
    });

    test("creates the passes in the order given, which orders the passes no edge orders", () => {
        for (const passes of [[...GPU_MESH_PASSES, ...GPU_WORLD_TEXT_PASSES], [...GPU_WORLD_TEXT_PASSES, ...GPU_MESH_PASSES]]) {
            const world = newWorld();
            const gpu = fakeGpu();
            installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), passes);
            expect(passOrder(world, passes)).toEqual(passes);
        }
    });

    test("the gpu sprite pass runs after the gpu mesh pass whichever order they are given in", () => {
        const meshesThenSprites = [...GPU_MESH_PASSES, ...GPU_SPRITE_PASSES];
        for (const passes of [meshesThenSprites, [...GPU_SPRITE_PASSES, ...GPU_MESH_PASSES]]) {
            const world = newWorld();
            const gpu = fakeGpu();
            installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore), passes);
            expect(passOrder(world, passes)).toEqual(meshesThenSprites);
        }
    });

    test("refuses a world that already renders through another backend and leaves it unchanged", () => {
        const world = newWorld();
        world.resources.insert(new PixelsRenderBackend());
        const gpu = fakeGpu();
        expect(() => installGpuBackend(world, gpu, new MemoryPixelPresenter(SIZE), GPU_MESH_PASSES)).toThrow("already renders through the pixels backend");
        expect(world.resources.tryGet(GpuDeviceResource)).toBeUndefined();
        expect(world.resources.tryGet(PixelPresenterResource)).toBeUndefined();
    });
});

describe("GpuCanvasPixelPresenter", () => {
    test("holds frames back while the surface it draws for is backlogged, and reports that surface's presentations as well as the GPU's", () => {
        const gpu = fakeGpu();
        let surfaceBacklogged = true;
        const surfaceListeners: (() => void)[] = [];
        const presenter = new GpuCanvasPixelPresenter({
            size: () => SIZE,
            onResize: () => ignore,
            backlogged: () => surfaceBacklogged,
            onPresented: listener => {
                surfaceListeners.push(listener);
                return () => surfaceListeners.splice(surfaceListeners.indexOf(listener), 1);
            },
        }, gpu, ignore);
        let presentations = 0;
        const stopListening = presenter.onPresented(() => presentations++);
        expect(presenter.backlogged()).toBe(true);
        surfaceBacklogged = false;
        for (const listener of [...surfaceListeners]) listener();
        expect([presenter.backlogged(), presentations]).toEqual([false, 1]);
        stopListening();
        expect(surfaceListeners.length).toBe(0);
        expect(new GpuCanvasPixelPresenter(new MemoryPixelPresenter(SIZE), gpu, ignore).backlogged()).toBe(false);
    });
});
