import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import type {UiLines} from "../../engine/ui/lines/uiLines";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import {FRONTMOST_DEPTH} from "./pixelFramebuffer";
import {boundsOf, rgbAt, tileMarksOf} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";
import {PIXELS_UI_LINES_PASSES} from "./uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const LINES_UNITS: ShownSize = {width: 20, height: 10};
const RED = resolveTextColorRgb(TextColor.RED, Color.BLACK), GREEN = resolveTextColorRgb(TextColor.GREEN, Color.BLACK);

function render(draw: (lines: UiLines) => void, panelUnits: ShownSize = LINES_UNITS): {scene: PixelScene, lines: UiLines} {
    const scene = new PixelScene({size: {widthPx: 240, heightPx: 192}, passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]});
    const lines = createLinesScene(scene.entityManager, LINES_UNITS, panelUnits);
    draw(lines);
    scene.settle();
    return {scene, lines};
}

describe("UiLines on the pixels backend", () => {
    test("draws a one pixel line between its endpoints in UI units, at UI depth, in its colour, a thicker line with a brush across it and a diagonal one through both axes", () => {
        const {scene} = render(lines => {
            lines.line(1, 1, 8, 1, TextColor.RED);
            lines.line(2, 2, 6, 2, TextColor.GREEN, 3);
        });
        expect(boundsOf(scene.frame(), RED)).toEqual({left: 8, top: 16, right: 65, bottom: 17, pixels: 57});
        const {top, bottom} = boundsOf(scene.frame(), GREEN);
        expect([top, bottom, scene.framebuffer.depthAt(32, 16)]).toEqual([31, 34, FRONTMOST_DEPTH]);
        const diagonal = render(lines => lines.line(10, 1, 14, 3, TextColor.RED)).scene.frame();
        expect([[80, 16], [96, 32], [112, 48]].map(([x, y]) => rgbAt(diagonal, x, y))).toEqual([RED, RED, RED]);
    });

    test("is clipped by its node's clip rect and marks what it drew for the gpu overlay", () => {
        const {scene} = render(lines => lines.line(0, 3, 19, 3, TextColor.RED), {width: 6, height: 10});
        expect(boundsOf(scene.frame(), RED)).toEqual({left: 0, top: 48, right: 48, bottom: 49, pixels: 48});
        expect(tileMarksOf(scene.framebuffer, Color.BLACK).unmarkedDrawnPixels).toBe(0);
    });

    test("unchanged lines present no new frame, and redrawn lines present one with the new line", () => {
        const {scene, lines} = render(drawn => drawn.line(1, 1, 8, 1, TextColor.RED)), settledFrames = scene.presenter.frames.length;
        scene.world.step();
        expect(scene.presenter.frames.length).toBe(settledFrames);
        lines.clear();
        lines.line(1, 2, 8, 2, TextColor.GREEN);
        scene.world.step();
        expect([scene.presenter.frames.length, boundsOf(scene.frame(), RED).pixels, boundsOf(scene.frame(), GREEN).top]).toEqual([settledFrames + 1, 0, 32]);
    });
});
