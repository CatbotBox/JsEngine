import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createLinesScene} from "../../engine/testing/uiLinesScene";
import type {ShownSize} from "../../engine/testing/worldViewScene";
import {World} from "../../engine/core/world";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import type {UiLines} from "../../engine/ui/lines/uiLines";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_LINES_PASSES} from "./uiLinesPixelPassSystem";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const SIZE = {widthPx: 240, heightPx: 192};
const SETTLE_STEPS = 3;
const LINES_UNITS: ShownSize = {width: 20, height: 10};
const NARROW_PANEL_UNITS: ShownSize = {width: 6, height: 10};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const BACKGROUND_RGB = 0x000000;
const RED_RGB = resolveTextColorRgb(TextColor.RED, BACKGROUND_RGB);
const GREEN_RGB = resolveTextColorRgb(TextColor.GREEN, BACKGROUND_RGB);
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const GREEN_BYTE = 1, BLUE_BYTE = 2;
const THICK = 3;
const REDRAWN_FRAMES = 1;

interface Rendered {
    readonly frame: PixelFrame;
    readonly framebuffer: PixelFramebuffer;
}

function render(draw: (lines: UiLines) => void, panelUnits: ShownSize = LINES_UNITS): Rendered {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    draw(createLinesScene(world.entityManager, LINES_UNITS, panelUnits));
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, framebuffer: world.resources.get(PixelFramebuffer)};
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const at = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[at] << RED_SHIFT) | (frame.rgba[at + GREEN_BYTE] << GREEN_SHIFT) | frame.rgba[at + BLUE_BYTE];
}

function column(frame: PixelFrame, x: number, from: number, to: number): number[] {
    return Array.from({length: to - from}, (_, index) => rgbAt(frame, x, from + index));
}

describe("UiLines on the pixels backend", () => {
    test("draws a one pixel line between its endpoints in UI units, at UI depth, in its colour", () => {
        const {frame, framebuffer} = render(lines => lines.line(1, 1, 8, 1, TextColor.RED));
        const y = UNIT_HEIGHT_PX;
        expect([rgbAt(frame, UNIT_WIDTH_PX, y), rgbAt(frame, 4 * UNIT_WIDTH_PX, y), rgbAt(frame, 8 * UNIT_WIDTH_PX, y)]).toEqual([RED_RGB, RED_RGB, RED_RGB]);
        expect([rgbAt(frame, UNIT_WIDTH_PX - 1, y), rgbAt(frame, 8 * UNIT_WIDTH_PX + 1, y), rgbAt(frame, 4 * UNIT_WIDTH_PX, y + 1)]).toEqual([BACKGROUND_RGB, BACKGROUND_RGB, BACKGROUND_RGB]);
        expect(framebuffer.depthAt(4 * UNIT_WIDTH_PX, y)).toBe(-Infinity);
    });

    test("a thicker line spreads a brush across it, and a diagonal one steps through both axes", () => {
        const {frame} = render(lines => {
            lines.line(2, 2, 6, 2, TextColor.GREEN, THICK);
            lines.line(10, 1, 14, 3, TextColor.RED);
        });
        const x = 4 * UNIT_WIDTH_PX, y = 2 * UNIT_HEIGHT_PX;
        expect(column(frame, x, y - 2, y + 3)).toEqual([BACKGROUND_RGB, GREEN_RGB, GREEN_RGB, GREEN_RGB, BACKGROUND_RGB]);
        expect([rgbAt(frame, 10 * UNIT_WIDTH_PX, UNIT_HEIGHT_PX), rgbAt(frame, 14 * UNIT_WIDTH_PX, 3 * UNIT_HEIGHT_PX)]).toEqual([RED_RGB, RED_RGB]);
        expect(rgbAt(frame, 12 * UNIT_WIDTH_PX, 2 * UNIT_HEIGHT_PX)).toBe(RED_RGB);
    });

    test("is clipped by its node's clip rect and marks what it drew for the gpu overlay", () => {
        const {frame, framebuffer} = render(lines => lines.line(0, 3, 19, 3, TextColor.RED), NARROW_PANEL_UNITS);
        const y = 3 * UNIT_HEIGHT_PX, edge = NARROW_PANEL_UNITS.width * UNIT_WIDTH_PX;
        expect([rgbAt(frame, edge - 1, y), rgbAt(frame, edge, y)]).toEqual([RED_RGB, BACKGROUND_RGB]);
        const tiles = framebuffer.drawnTiles;
        const tileOf = (px: number, py: number): number => tiles.drawn[Math.floor(py / tiles.tileSizePx) * tiles.columns + Math.floor(px / tiles.tileSizePx)];
        expect(tileOf(edge - 1, y)).not.toBe(0);
    });

    test("unchanged lines present no new frame, and redrawn lines present one with the new line", () => {
        const presenter = new MemoryPixelPresenter(SIZE);
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, [...PIXELS_UI_PASSES, ...PIXELS_UI_LINES_PASSES]);
        world.entityManager.createEntity("camera", [new Camera()]);
        const lines = createLinesScene(world.entityManager, LINES_UNITS, LINES_UNITS);
        lines.line(1, 1, 8, 1, TextColor.RED);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const settledFrames = presenter.frames.length;
        world.step();
        const framesOfUnchangedStep = presenter.frames.length;
        lines.clear();
        lines.line(1, 2, 8, 2, TextColor.GREEN);
        world.step();
        expect([framesOfUnchangedStep, presenter.frames.length]).toEqual([settledFrames, settledFrames + REDRAWN_FRAMES]);
        expect([rgbAt(presenter.lastFrame!, 4 * UNIT_WIDTH_PX, UNIT_HEIGHT_PX), rgbAt(presenter.lastFrame!, 4 * UNIT_WIDTH_PX, 2 * UNIT_HEIGHT_PX)]).toEqual([BACKGROUND_RGB, GREEN_RGB]);
    });
});
