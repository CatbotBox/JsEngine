import {describe, expect, test} from "../../engine/testing/harness";
import {GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {UNSCALED_WORLD_VIEW, UNZOOMED_WORLD_VIEW, UiWorldView} from "../../engine/ui";
import {componentOf} from "../../engine/testing/uiTestRig";
import {createOverlay, createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import type {ShownSize, WorldViewScene} from "../../engine/testing/worldViewScene";
import type {PixelFrame} from "./pixelFrame";
import {FRONTMOST_DEPTH} from "./pixelFramebuffer";
import {rgbAt} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";
import {PIXELS_UI_WORLD_VIEW_PASSES} from "./uiWorldViewPixelPassSystem";

const VIEW_UNITS: ShownSize = {width: 10, height: 4};
const VIEW_PX: ShownSize = {width: 80, height: 64};
const WIDE_PANEL_UNITS: ShownSize = {width: 20, height: 6};
const BLACK = 0x000000;
const OPAQUE = 0xFF;
const FRAME_BLUE = 0x7F;
const ENABLED = true;
const DISABLED = false;

function positionRgb(x: number, y: number): number {
    return x << RED_SHIFT | y << GREEN_SHIFT | FRAME_BLUE;
}

function positionFrame({width, height}: ShownSize): PixelFrame {
    const pixels = Array.from({length: width * height}, (_, pixel) => [pixel % width, Math.floor(pixel / width), FRAME_BLUE, OPAQUE]);
    return {widthPx: width, heightPx: height, rgba: Uint8ClampedArray.from(pixels.flat()), pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16};
}

interface Rendered {
    readonly scene: PixelScene;
    readonly source: RecordingWorldViewSource;
    readonly view: WorldViewScene;
}

function render(frame: unknown, panelUnits: ShownSize = WIDE_PANEL_UNITS, pixelScale: number = UNSCALED_WORLD_VIEW, zoom: number = UNZOOMED_WORLD_VIEW): Rendered {
    const scene = new PixelScene({passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_WORLD_VIEW_PASSES]}), source = new RecordingWorldViewSource();
    source.present(frame);
    const view = createWorldViewScene(scene.entityManager, source, VIEW_UNITS, panelUnits);
    Object.assign(componentOf(scene.entityManager, view.view, UiWorldView), {pixelScale, zoom});
    scene.settle();
    return {scene, source, view};
}

describe("UiWorldView on the pixels backend", () => {
    test("reports its laid-out size in framebuffer pixels and copies the newest frame into its rect at UI depth, under UI drawn after it", () => {
        const {scene, source} = render(positionFrame(VIEW_PX));
        expect([source.shown, source.framesShown > 0, scene.framebuffer.depthAt(30, 30)]).toEqual([VIEW_PX, true, FRONTMOST_DEPTH]);
        expect([[0, 0], [79, 63], [80, 0]].map(([x, y]) => rgbAt(scene.frame(), x, y))).toEqual([positionRgb(0, 0), positionRgb(79, 63), BLACK]);
        createOverlay(scene.entityManager, {width: 2, height: 1}, TextColor.RED);
        const covered = scene.settle();
        expect([rgbAt(covered, 0, 0), rgbAt(covered, 16, 16)]).toEqual([resolveTextColorRgb(TextColor.RED, BLACK), positionRgb(16, 16)]);
    });

    test("a pixel scale shows its source the view's size over the scale and draws each frame pixel as a scale by scale block", () => {
        const halved = {width: 40, height: 32}, {scene, source} = render(positionFrame(halved), WIDE_PANEL_UNITS, 2), frame = scene.frame();
        expect(source.shown).toEqual(halved);
        expect([[0, 0], [1, 1], [2, 1], [3, 3], [79, 63], [80, 0]].map(([x, y]) => rgbAt(frame, x, y)))
            .toEqual([positionRgb(0, 0), positionRgb(0, 0), positionRgb(1, 0), positionRgb(1, 1), positionRgb(39, 31), BLACK]);
    });

    test("a zoom enlarges the frame by any amount and averages its pixels when it makes it smaller", () => {
        const enlarged = render(positionFrame({width: 20, height: 16}), WIDE_PANEL_UNITS, 2, 1.5), frame = enlarged.scene.frame();
        expect(enlarged.source.shown).toEqual({width: 26, height: 21});
        expect([[0, 0], [2, 2], [3, 0], [59, 47], [60, 0]].map(([x, y]) => rgbAt(frame, x, y)))
            .toEqual([positionRgb(0, 0), positionRgb(0, 0), positionRgb(1, 0), positionRgb(19, 15), BLACK]);
        const reduced = render(positionFrame({width: 40, height: 32}), WIDE_PANEL_UNITS, UNSCALED_WORLD_VIEW, 0.25).scene.frame();
        expect([[0, 0], [1, 2], [9, 7], [10, 0]].map(([x, y]) => rgbAt(reduced, x, y))).toEqual([positionRgb(2, 2), positionRgb(6, 10), positionRgb(38, 30), BLACK]);
    });

    test("is clipped like other UI content and copies only what the frame covers, while reporting its whole size", () => {
        const clipped = render(positionFrame(VIEW_PX), {width: 6, height: 6});
        expect(clipped.source.shown).toEqual(VIEW_PX);
        expect([[47, 0], [48, 0]].map(([x, y]) => rgbAt(clipped.scene.frame(), x, y))).toEqual([positionRgb(47, 0), BLACK]);
        const partial = render(positionFrame({width: 40, height: 32})).scene.frame();
        expect([[39, 31], [40, 0], [0, 32]].map(([x, y]) => rgbAt(partial, x, y))).toEqual([positionRgb(39, 31), BLACK, BLACK]);
    });

    test("a drawn view wakes its world when its source has a new frame; one no longer drawn hides its source and stops watching it, and shows it again once it is drawn", () => {
        const {scene, source, view: {panel}} = render(positionFrame(VIEW_PX));
        let wakes = 0;
        scene.world.wake = () => wakes++;
        source.present(positionFrame(VIEW_PX));
        expect([source.newFrameWatchers, wakes]).toEqual([1, 1]);
        scene.entityManager.setEnabledState(panel, DISABLED);
        scene.settle();
        const wakesWhileHidden = wakes;
        source.present(positionFrame(VIEW_PX));
        expect([source.shown, source.hides > 0, source.newFrameWatchers, wakes]).toEqual([undefined, true, 0, wakesWhileHidden]);
        scene.entityManager.setEnabledState(panel, ENABLED);
        scene.settle();
        expect(source.shown).toEqual(VIEW_PX);
    });

    test("a frame that is not a pixel frame draws nothing but the view still reports its size", () => {
        const {scene, source} = render({widthPx: VIEW_PX.width});
        expect([rgbAt(scene.frame(), 0, 0), source.shown, source.framesShown]).toEqual([BLACK, VIEW_PX, 0]);
    });
});
