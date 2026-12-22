import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createOverlay, createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import type {ShownSize, WorldViewScene} from "../../engine/testing/worldViewScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {installPixelsBackend} from "./pixelsBackend";
import {UNSCALED_WORLD_VIEW, UiWorldView} from "../../engine/ui/node/uiWorldView";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";
import {PIXELS_UI_WORLD_VIEW_PASSES} from "./uiWorldViewPixelPassSystem";

const SIZE = {widthPx: 240, heightPx: 160};
const SETTLE_STEPS = 3;
const VIEW_UNITS: ShownSize = {width: 10, height: 4};
const VIEW_WIDTH_PX = 80, VIEW_HEIGHT_PX = 64;
const WIDE_PANEL_UNITS: ShownSize = {width: 20, height: 6};
const NARROW_PANEL_UNITS: ShownSize = {width: 6, height: 6};
const NARROW_PANEL_WIDTH_PX = 48;
const SMALL_FRAME_WIDTH_PX = 40, SMALL_FRAME_HEIGHT_PX = 32;
const OVERLAY_UNITS: ShownSize = {width: 2, height: 1};
const OVERLAY_SIZE_PX = 16;
const INSIDE_PX = 30;
const BACKGROUND_RGB = 0x000000;
const RED_RGB = resolveTextColorRgb(TextColor.RED, BACKGROUND_RGB);
const FRAME_BLUE = 0x7F;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const GREEN_BYTE = 1, BLUE_BYTE = 2, ALPHA_BYTE = 3;
const OPAQUE = 0xFF;
const PIXELS_PER_SCREEN_UNIT = 8;
const WITH_OVERLAY = true;
const WITHOUT_OVERLAY = false;
const ENABLED = true;
const DISABLED = false;
const DOUBLED = 2;
const ONE_WATCHER = 1;
const NO_WATCHERS = 0;
const ONE_WAKE = 1;

interface Rendered {
    readonly world: World;
    readonly presenter: MemoryPixelPresenter;
    readonly scene: WorldViewScene;
}

function frameRgb(x: number, y: number): number {
    return (x << RED_SHIFT) | (y << GREEN_SHIFT) | FRAME_BLUE;
}

function pixelFrame(widthPx: number, heightPx: number): PixelFrame {
    const rgba = new Uint8ClampedArray(widthPx * heightPx * RGBA_BYTES_PER_PIXEL);
    for (let y = 0; y < heightPx; y++) {
        for (let x = 0; x < widthPx; x++) {
            const at = (y * widthPx + x) * RGBA_BYTES_PER_PIXEL;
            rgba[at] = x;
            rgba[at + GREEN_BYTE] = y;
            rgba[at + BLUE_BYTE] = FRAME_BLUE;
            rgba[at + ALPHA_BYTE] = OPAQUE;
        }
    }
    return {widthPx, heightPx, rgba, pixelsPerScreenUnitX: PIXELS_PER_SCREEN_UNIT, pixelsPerScreenUnitY: PIXELS_PER_SCREEN_UNIT};
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const at = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[at] << RED_SHIFT) | (frame.rgba[at + GREEN_BYTE] << GREEN_SHIFT) | frame.rgba[at + BLUE_BYTE];
}

function settle(world: World): void {
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
}

function render(source: RecordingWorldViewSource, panelUnits: ShownSize, withOverlay: boolean = WITHOUT_OVERLAY, pixelScale: number = UNSCALED_WORLD_VIEW): Rendered {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, [...PIXELS_UI_PASSES, ...PIXELS_UI_WORLD_VIEW_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    const scene = createWorldViewScene(world.entityManager, source, VIEW_UNITS, panelUnits);
    if (withOverlay) createOverlay(world.entityManager, OVERLAY_UNITS, TextColor.RED);
    world.entityManager.getComponent<UiWorldView>(scene.view, UiWorldView)!.pixelScale = pixelScale;
    settle(world);
    return {world, presenter, scene};
}

describe("UiWorldView on the pixels backend", () => {
    test("reports its laid-out size in framebuffer pixels and copies the newest frame into its rect at UI depth", () => {
        const source = new RecordingWorldViewSource();
        source.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        const {world, presenter} = render(source, WIDE_PANEL_UNITS);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        const frame = presenter.lastFrame!;
        expect(rgbAt(frame, 0, 0)).toBe(frameRgb(0, 0));
        expect(rgbAt(frame, VIEW_WIDTH_PX - 1, VIEW_HEIGHT_PX - 1)).toBe(frameRgb(VIEW_WIDTH_PX - 1, VIEW_HEIGHT_PX - 1));
        expect(rgbAt(frame, VIEW_WIDTH_PX, 0)).toBe(BACKGROUND_RGB);
        expect(world.resources.get(PixelFramebuffer).depthAt(INSIDE_PX, INSIDE_PX)).toBe(-Infinity);
        expect(source.framesShown).toBeGreaterThan(0);
    });

    test("a pixel scale shows its source the view's size over the scale and draws each frame pixel as a scale by scale block", () => {
        const source = new RecordingWorldViewSource();
        source.present(pixelFrame(VIEW_WIDTH_PX / DOUBLED, VIEW_HEIGHT_PX / DOUBLED));
        const frame = render(source, WIDE_PANEL_UNITS, WITHOUT_OVERLAY, DOUBLED).presenter.lastFrame!;
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX / DOUBLED, height: VIEW_HEIGHT_PX / DOUBLED});
        expect([rgbAt(frame, 0, 0), rgbAt(frame, 1, 1), rgbAt(frame, DOUBLED, 1), rgbAt(frame, DOUBLED + 1, DOUBLED + 1)])
            .toEqual([frameRgb(0, 0), frameRgb(0, 0), frameRgb(1, 0), frameRgb(1, 1)]);
        expect(rgbAt(frame, VIEW_WIDTH_PX - 1, VIEW_HEIGHT_PX - 1)).toBe(frameRgb(VIEW_WIDTH_PX / DOUBLED - 1, VIEW_HEIGHT_PX / DOUBLED - 1));
        expect(rgbAt(frame, VIEW_WIDTH_PX, 0)).toBe(BACKGROUND_RGB);
    });

    test("is clipped like other UI content and copies only what the frame covers, while reporting its whole size", () => {
        const clipped = new RecordingWorldViewSource();
        clipped.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        const narrow = render(clipped, NARROW_PANEL_UNITS).presenter.lastFrame!;
        expect(clipped.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        expect(rgbAt(narrow, NARROW_PANEL_WIDTH_PX - 1, 0)).toBe(frameRgb(NARROW_PANEL_WIDTH_PX - 1, 0));
        expect(rgbAt(narrow, NARROW_PANEL_WIDTH_PX, 0)).toBe(BACKGROUND_RGB);
        const small = new RecordingWorldViewSource();
        small.present(pixelFrame(SMALL_FRAME_WIDTH_PX, SMALL_FRAME_HEIGHT_PX));
        const partial = render(small, WIDE_PANEL_UNITS).presenter.lastFrame!;
        expect(rgbAt(partial, SMALL_FRAME_WIDTH_PX - 1, SMALL_FRAME_HEIGHT_PX - 1)).toBe(frameRgb(SMALL_FRAME_WIDTH_PX - 1, SMALL_FRAME_HEIGHT_PX - 1));
        expect(rgbAt(partial, SMALL_FRAME_WIDTH_PX, 0)).toBe(BACKGROUND_RGB);
        expect(rgbAt(partial, 0, SMALL_FRAME_HEIGHT_PX)).toBe(BACKGROUND_RGB);
    });

    test("UI drawn after the view, like a popup root, draws over the frame", () => {
        const source = new RecordingWorldViewSource();
        source.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        const frame = render(source, WIDE_PANEL_UNITS, WITH_OVERLAY).presenter.lastFrame!;
        expect(rgbAt(frame, 0, 0)).toBe(RED_RGB);
        expect(rgbAt(frame, OVERLAY_SIZE_PX, OVERLAY_SIZE_PX)).toBe(frameRgb(OVERLAY_SIZE_PX, OVERLAY_SIZE_PX));
    });

    test("hides its source while it is not drawn and shows it again once it is", () => {
        const source = new RecordingWorldViewSource();
        source.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        const {world, scene} = render(source, WIDE_PANEL_UNITS);
        world.entityManager.setEnabledState(scene.panel, DISABLED);
        settle(world);
        expect(source.shown).toBeUndefined();
        expect(source.hides).toBeGreaterThan(0);
        world.entityManager.setEnabledState(scene.panel, ENABLED);
        settle(world);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
    });

    test("a drawn view wakes its world when its source has a new frame, and stops watching the source once it is not drawn", () => {
        const source = new RecordingWorldViewSource();
        source.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        const {world, scene} = render(source, WIDE_PANEL_UNITS);
        let wakes = 0;
        world.wake = () => wakes++;
        source.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        expect([source.newFrameWatchers, wakes]).toEqual([ONE_WATCHER, ONE_WAKE]);
        world.entityManager.setEnabledState(scene.panel, DISABLED);
        settle(world);
        const wakesWhileHidden = wakes;
        source.present(pixelFrame(VIEW_WIDTH_PX, VIEW_HEIGHT_PX));
        expect([source.newFrameWatchers, wakes]).toEqual([NO_WATCHERS, wakesWhileHidden]);
    });

    test("a frame that is not a pixel frame draws nothing but the view still reports its size", () => {
        const source = new RecordingWorldViewSource();
        source.present({widthPx: VIEW_WIDTH_PX});
        const frame = render(source, WIDE_PANEL_UNITS).presenter.lastFrame!;
        expect(rgbAt(frame, 0, 0)).toBe(BACKGROUND_RGB);
        expect(source.shown).toEqual({width: VIEW_WIDTH_PX, height: VIEW_HEIGHT_PX});
        expect(source.framesShown).toBe(0);
    });
});
