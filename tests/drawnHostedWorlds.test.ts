import {describe, expect, test} from "../src/engine/testing/harness";
import {EntityQuery, World} from "../src/engine/core";
import type {HostedPicture} from "../src/engine/hostedWorlds/hostedPictureFrames";
import {HostedWorldDrawers} from "../src/engine/hostedWorlds/hostedWorldRendering";
import type {HostedWorldBackendInstaller, HostedWorldDrawerLoaders} from "../src/engine/hostedWorlds/hostedWorldRendering";
import type {HostedWorldViewOptions} from "../src/engine/hostedWorlds/hostedWorldView";
import {PointerButton} from "../src/engine/input/pointerButton";
import {Camera} from "../src/engine/rendering/camera";
import {activeRenderBackend} from "../src/engine/rendering/renderBackend";
import type {RenderBackendKind} from "../src/engine/rendering/renderBackend";
import {ScreenSize} from "../src/engine/rendering/screenSize";
import {HostedWorldScene} from "../src/engine/testing/hostedWorldScene";
import {pointerDown, pointerUp} from "../src/engine/testing/inputEvents";
import {MemoryPlatform} from "../src/engine/testing/memoryPlatform";
import type {ShownSize} from "../src/engine/testing/worldViewScene";
import {drawHostedCells} from "../src/backends/cells/hosted";
import type {OffscreenCanvasFactory} from "../src/backends/cells/hosted/hostedCellCanvas";
import {CellPresenterResource} from "../src/backends/cells/cellPresenterResource";
import {CELLS_UI_PASSES} from "../src/backends/cells/uiCellPassSystem";
import {drawHostedPixels} from "../src/backends/pixels/hosted";
import {MemoryPixelPresenter} from "../src/backends/pixels/memoryPixelPresenter";
import {PixelPresenterResource} from "../src/backends/pixels/pixelPresenterResource";
import {PIXELS_UI_PASSES} from "../src/backends/pixels/uiPixelPassSystem";
import {installGpuBackend, replaceGpuPresentation} from "../src/backends/gpu/gpuBackend";
import type {GpuPresentation} from "../src/backends/gpu/gpuBackend";
import {GpuCanvasPixelPresenter} from "../src/backends/gpu/gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../src/backends/gpu/gpuDeviceResource";
import {GpuFrame} from "../src/backends/gpu/gpuFrame";
import type {GpuWorldViewFrame} from "../src/backends/gpu/gpuWorldViewFrame";
import {WORLD_VIEW_NAME} from "../src/backends/gpu/gpuWorldViewTargets";
import {HostedGpuWorlds} from "../src/backends/gpu/hostedGpuWorlds";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../src/backends/gpu/testing/fakeGpuDevice";
import {consoleRecorderPerTest} from "../src/backends/gpu/testing/consoleRecording";
import {GPU_UI_PASSES} from "../src/backends/gpu/ui/uiGpuPassSystem";
import {GPU_UI_WORLD_VIEW_PASSES} from "../src/backends/gpu/uiWorldViewGpuPassSystem";

type DrawnKind = "cells" | "pixels";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const PAGE = {widthPx: 800, heightPx: 480};
const VIEW: ShownSize = {width: 80, height: 25};
const VIEW_PX = {width: 640, height: 400};
const SMALLER_VIEW: ShownSize = {width: 40, height: 20};
const DRAWN_KINDS: readonly DrawnKind[] = ["cells", "pixels"];
const PASSES = {cells: CELLS_UI_PASSES, pixels: PIXELS_UI_PASSES};
const PRESENTERS = {cells: CellPresenterResource, pixels: PixelPresenterResource};
const FONT_SIZE = /^([\d.]+)px/;
const FONT_PX = 15, GLYPH_WIDTH_PER_EM = 9 / FONT_PX, ASCENT_PER_EM = 14 / FONT_PX, DESCENT_PER_EM = 4 / FONT_PX;
const RGBA_BYTES = 4;
const SETTLE_FRAMES = 5;
const CLOSED_VIEWS = 6;
const MOST_VIEWS_ON_THE_STACK = 1;
const COLLECT_NOW = true;

const recordConsole = consoleRecorderPerTest();
const bunOrNone = (globalThis as {Bun?: {gc(force: boolean): void}}).Bun;

function ignore(): void {
}

class DrawingContext {
    public font = "";
    public fillStyle: unknown = "";
    public textBaseline = "";
    public readonly texts: string[] = [];
    public reads = 0;
    public fills = 0;

    public readonly clearRect = ignore;
    public readonly drawImage = ignore;
    public readonly save = ignore;
    public readonly restore = ignore;
    public readonly beginPath = ignore;
    public readonly rect = ignore;
    public readonly clip = ignore;

    public fillRect(): void {
        this.fills++;
    }

    public fillText(text: string): void {
        this.texts.push(text);
    }

    public measureText(): {readonly width: number, readonly fontBoundingBoxAscent: number, readonly fontBoundingBoxDescent: number} {
        const sizePx = Number(FONT_SIZE.exec(this.font)![1]);
        return {width: sizePx * GLYPH_WIDTH_PER_EM, fontBoundingBoxAscent: sizePx * ASCENT_PER_EM, fontBoundingBoxDescent: sizePx * DESCENT_PER_EM};
    }

    public getImageData(_x: number, _y: number, width: number, height: number): {readonly data: Uint8ClampedArray} {
        this.reads++;
        return {data: new Uint8ClampedArray(width * height * RGBA_BYTES).fill(this.reads)};
    }
}

class DrawingCanvas {
    public width = 1;
    public height = 1;
    public readonly context = new DrawingContext();

    public getContext(): DrawingContext {
        return this.context;
    }
}

class Page {
    public readonly world = new World({platform: new MemoryPlatform()});
    public device = new FakeGpuDevice();
    public canvases: DrawingCanvas[] = [];

    public constructor() {
        const {device, presenter} = this.presentation();
        installGpuBackend(this.world, device, presenter, [...GPU_UI_PASSES, ...GPU_UI_WORLD_VIEW_PASSES]);
        this.world.entityManager.createEntity("camera", [new Camera()]);
    }

    public drawers(): HostedWorldDrawerLoaders {
        const createCanvas: OffscreenCanvasFactory = () => {
            const canvas = new DrawingCanvas();
            this.canvases.push(canvas);
            return canvas as unknown as OffscreenCanvas;
        };
        const drawCells: HostedWorldBackendInstaller = (child, frames, passes) => drawHostedCells(child, frames, passes, createCanvas);
        return {cells: async () => drawCells, pixels: () => drawHostedPixels};
    }

    public loseDevice(): void {
        this.device = new FakeGpuDevice();
        replaceGpuPresentation(this.world, () => this.presentation());
    }

    public copiedSizes(): (readonly [unknown, unknown])[] {
        return this.worldViewWrites().map(({size}) => {
            const {width, height} = size as GPUExtent3DDictStrict;
            return [width, height];
        });
    }

    public worldViewWrites(): FakeGpuDevice["queue"]["textureWrites"] {
        return this.device.queue.textureWrites.filter(({texture}) => texture.descriptor.label === WORLD_VIEW_NAME);
    }

    private presentation(): GpuPresentation {
        const gpu = this.device, canvas = new FakeCanvas();
        const device = new GpuDeviceResource(gpu, new GpuFrame(gpu, new FakeCanvasContext(canvas, FORMAT), canvas, FORMAT), undefined);
        return {device, presenter: new GpuCanvasPixelPresenter(new MemoryPixelPresenter(PAGE), device, ignore)};
    }
}

interface DrawnScene {
    readonly page: Page;
    readonly scene: HostedWorldScene;
}

async function framesOn({page, scene}: DrawnScene, count: number = SETTLE_FRAMES): Promise<void> {
    for (let frame = 0; frame < count; frame++) {
        await scene.frames(1);
        page.device.queue.completeSubmittedWork();
        await scene.frames(1);
    }
}

function sceneOn(page: Page, kind: DrawnKind, options: Partial<HostedWorldViewOptions> = {}): HostedWorldScene {
    const scene: HostedWorldScene = new HostedWorldScene(page.world, VIEW, {drawnBy: kind, backends: {[kind]: () => ({passes: PASSES[kind], start: () => scene.child.start("child")})}, ...options});
    return scene;
}

async function drawnScene(kind: DrawnKind, options: Partial<HostedWorldViewOptions> = {}): Promise<DrawnScene> {
    recordConsole();
    const page = new Page();
    page.world.resources.insert(new HostedWorldDrawers("gpu", page.drawers()));
    const drawn = {page, scene: sceneOn(page, kind, options)};
    await framesOn(drawn);
    return drawn;
}

function shownFrame({scene}: DrawnScene): GpuWorldViewFrame {
    return scene.view.frames.frame as GpuWorldViewFrame;
}

function shownSizes(drawn: DrawnScene): Record<"canvas" | "view" | "unit", readonly number[]> {
    const {bitmap, widthPx, heightPx} = shownFrame(drawn), {x, y} = drawn.scene.view.frames.screenUnit!;
    return {canvas: [bitmap.width, bitmap.height], view: [widthPx, heightPx], unit: [x, y]};
}

function screenOf({scene: {child: {world}}}: DrawnScene): number[] {
    const {x, y} = world.entityManager.getComponent<ScreenSize>(new EntityQuery(world, [ScreenSize]).firstEntity()!, ScreenSize)!;
    return [x, y];
}

describe("a hosted world drawn by another renderer on the graphics card", () => {
    for (const kind of DRAWN_KINDS) {
        test(`a world on ${kind} renders with its own kind, and the page uploads its picture once per frame that changed`, async () => {
            const drawn = await drawnScene(kind), {page, scene} = drawn;
            expect([scene.view.state, scene.view.error, activeRenderBackend(scene.child.world), activeRenderBackend(page.world)]).toEqual(["running", undefined, kind, "gpu"]);
            expect([scene.child.world.resources.tryGet(GpuDeviceResource), page.world.resources.get(HostedGpuWorlds).count]).toEqual([undefined, 0]);
            const before = shownFrame(drawn), uploads = page.worldViewWrites().length, {rgba} = before.bitmap as HostedPicture;
            expect([[...page.worldViewWrites().at(-1)!.data as Uint8ClampedArray].every((byte, at) => byte === rgba[at]), page.device.queue.externalImageCopies.length]).toEqual([true, 0]);
            await framesOn(drawn);
            expect([shownFrame(drawn) === before, page.worldViewWrites().length]).toEqual([true, uploads]);
            scene.child.show("changed");
            await framesOn(drawn);
            expect([shownFrame(drawn) === before, page.worldViewWrites().length]).toEqual([false, uploads + 1]);
        });

        test(`a world on ${kind} keeps its picture when the page gets a new device`, async () => {
            const drawn = await drawnScene(kind), {page, scene} = drawn, before = shownFrame(drawn);
            page.loseDevice();
            await framesOn(drawn);
            expect([scene.view.state, shownFrame(drawn) === before, page.copiedSizes()]).toEqual(["running", true, [[before.bitmap.width, before.bitmap.height]]]);
            scene.child.show("changed");
            await framesOn(drawn);
            expect(page.copiedSizes().length).toBe(2);
        });

        test(`a world on ${kind} that fails keeps its last picture, and closing its view empties the canvases`, async () => {
            const drawn = await drawnScene(kind), {page, scene} = drawn, before = shownSizes(drawn);
            scene.child.failure = new Error("broken game");
            await framesOn(drawn);
            expect([scene.view.state, shownSizes(drawn)]).toEqual(["failed", before]);
            scene.view.close();
            expect([scene.view.frames.frame, scene.view.frames.listenerCount, page.canvases.map(({width, height}) => [width, height])]).toEqual([undefined, 0, page.canvases.map(() => [0, 0])]);
        });

        if (bunOrNone !== undefined) test(`a closed view lets go of its world on ${kind}, the canvases and the presenter`, async () => {
            recordConsole();
            const page = new Page();
            page.world.resources.insert(new HostedWorldDrawers("gpu", page.drawers()));
            const closed: WeakRef<object>[][] = [];
            for (let count = 0; count < CLOSED_VIEWS; count++) closed.push(await openedAndClosed(page, kind));
            await sceneOn(page, kind).frames(SETTLE_FRAMES);
            bunOrNone.gc(COLLECT_NOW);
            const alive = closed[0].map((_, part) => closed.filter(parts => parts[part].deref() !== undefined).length);
            expect(alive.map(count => count <= MOST_VIEWS_ON_THE_STACK)).toEqual(kind === "cells" ? [true, true, true, true] : [true, true]);
        });
    }

    test("cells get a font of about 9x18 px, or as large as the cells the world asks for allow, and the pointer hits the cell it points at", async () => {
        const usual = await drawnScene("cells");
        expect([screenOf(usual)[0], shownSizes(usual)]).toEqual([71, {canvas: [71 * 9, 22 * 18], view: [640, 400], unit: [640 / 71, 400 / 22]}]);
        const drawn = await drawnScene("cells", {leastCells: {width: 40, height: 10}}), {page, scene} = drawn;
        expect([shownSizes(drawn), page.canvases[0].context.fills > 0, page.canvases[1].context.texts.includes("h")]).toEqual([{canvas: [640, 384], view: [640, 400], unit: [16, 400 / 12]}, true, true]);
        scene.child.takeEvents();
        await scene.frames(SETTLE_FRAMES, [pointerDown(PointerButton.Left, 40, 12.5), pointerUp(PointerButton.Left, 40, 12.5)]);
        expect(scene.child.takeEvents()).toEqual([pointerDown(PointerButton.Left, 20, 6), pointerUp(PointerButton.Left, 20, 6)]);
    });

    test("cells that ask for more than the view has pixels still get them", async () => {
        const drawn = await drawnScene("cells", {leastCells: {width: 1000, height: 10}});
        expect([screenOf(drawn)[0], shownSizes(drawn).unit[0], shownSizes(drawn).canvas[0]]).toEqual([1000, 0.64, 1000]);
    });

    test("pixels have the size of the view's, or larger ones when it asks for them, which the page enlarges", async () => {
        const usual = await drawnScene("pixels");
        expect([screenOf(usual), shownSizes(usual)]).toEqual([[80, 25], {canvas: [640, 400], view: [640, 400], unit: [8, 16]}]);
        const drawn = await drawnScene("pixels", {pixelSize: 4}), {page, scene} = drawn;
        expect([screenOf(drawn), shownSizes(drawn), page.canvases.length]).toEqual([[20, 6.25], {canvas: [160, 100], view: [640, 400], unit: [32, 64]}, 0]);
        scene.child.takeEvents();
        await scene.frames(SETTLE_FRAMES, [pointerDown(PointerButton.Left, 40, 12), pointerUp(PointerButton.Left, 40, 12)]);
        expect(scene.child.takeEvents()).toEqual([pointerDown(PointerButton.Left, 10, 3), pointerUp(PointerButton.Left, 10, 3)]);
    });

    test("a view of another size gets a picture of that size, also when its world keeps the number of its cells", async () => {
        const cells = await drawnScene("cells", {leastCells: {width: 40, height: 10}});
        cells.scene.resize({width: 40, height: 12.5});
        await framesOn(cells);
        expect(shownSizes(cells)).toEqual({canvas: [320, 192], view: [320, 200], unit: [8, 200 / 12]});
        const pixels = await drawnScene("pixels", {pixelSize: 4});
        pixels.scene.resize(SMALLER_VIEW);
        await framesOn(pixels);
        expect([shownSizes(pixels), pixels.page.copiedSizes().at(-1)]).toEqual([{canvas: [80, 80], view: [320, 320], unit: [32, 64]}, [80, 80]]);
    });

    test("a view that has no drawer, no backend or no whole pixel size says so", async () => {
        const failureWith = async (kind: DrawnKind, options: Partial<HostedWorldViewOptions>, drawerParent?: RenderBackendKind): Promise<string> => {
            const page = new Page();
            if (drawerParent !== undefined) page.world.resources.insert(new HostedWorldDrawers(drawerParent, page.drawers()));
            const scene = sceneOn(page, kind, options);
            await scene.frames(SETTLE_FRAMES);
            return `${scene.view.state}: ${(scene.view.error as Error).message}`;
        };
        recordConsole();
        const noDrawer = "failed: this world renders with gpu and has no drawer for a hosted world on cells: insert HostedWorldDrawers with one";
        expect([
            await failureWith("cells", {}), await failureWith("cells", {}, "pixels"), await failureWith("cells", {backends: {}}, "gpu"), await failureWith("pixels", {pixelSize: 1.5}, "gpu"),
        ]).toEqual([noDrawer, noDrawer, "failed: the hosted world has no backend for cells, which its view is drawn by", "failed: pixelSize is a whole number from 1 up, not 1.5"]);
    });
});

async function openedAndClosed(page: Page, kind: DrawnKind): Promise<WeakRef<object>[]> {
    const scene = sceneOn(page, kind);
    await framesOn({page, scene});
    expect([scene.view.state, scene.view.frames.frame === undefined]).toEqual(["running", false]);
    const {world} = scene.child, held = [world, world.resources.get<CellPresenterResource | PixelPresenterResource>(PRESENTERS[kind]).presenter, ...page.canvases];
    page.canvases = [];
    page.device.queue.textureWrites.length = 0;
    page.world.entityManager.destroyEntity(scene.entity);
    await framesOn({page, scene});
    return held.map(part => new WeakRef<object>(part));
}
