import {describe, expect, test} from "../../engine/testing/harness";
import {FRONTMOST_DEPTH, PixelFramebuffer} from "./pixelFramebuffer";
import {mixRgb, OPAQUE_ALPHA, pixelOfRgb, rgbOfPixel, TRANSPARENT_ALPHA} from "./pixelPacking";
import {HALF} from "../../engine/math/units";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {DRAWN_TILE_SIZE_PX} from "./pixelDrawnTiles";

const SIZE = {widthPx: 4, heightPx: 3};
const BACKGROUND_RGB = 0x102030;
const PIXELS_PER_UNIT_X = 8;
const RED_RGB = 0xFF0000, BLUE_RGB = 0x0000FF;
const NEAR = 1, FAR = 5;
const HALF_ALPHA = 128;
const FILL_LEFT = 1, FILL_TOP = 0, FILL_RIGHT = 3, FILL_BOTTOM = 2;

const TILED_SIZE = {widthPx: DRAWN_TILE_SIZE_PX * 3 - 5, heightPx: DRAWN_TILE_SIZE_PX * 2 + 3};
const OTHER_BACKGROUND_RGB = 0x405060;
const GREEN_RGB = 0x00FF00;
const DRAWN_RECTS = [
    {left: 2, top: 3, right: 20, bottom: 9},
    {left: DRAWN_TILE_SIZE_PX * 2, top: DRAWN_TILE_SIZE_PX * 2, right: TILED_SIZE.widthPx, bottom: TILED_SIZE.heightPx},
];
const UNMARKED_X = DRAWN_TILE_SIZE_PX + 3, UNMARKED_Y = DRAWN_TILE_SIZE_PX + 2;
const REDRAWN = new SnappedUiRect().set(5, 6, DRAWN_TILE_SIZE_PX * 2 + 4, DRAWN_TILE_SIZE_PX * 2 + 1);

function tiledFramebuffer(backgroundRgb: number = BACKGROUND_RGB): PixelFramebuffer {
    const buffer = new PixelFramebuffer();
    buffer.beginFrame(TILED_SIZE, backgroundRgb, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
    return buffer;
}

function drawRects(buffer: PixelFramebuffer): void {
    for (const rect of DRAWN_RECTS) {
        for (let y = rect.top; y < rect.bottom; y++) for (let x = rect.left; x < rect.right; x++) buffer.writeRgb(y * buffer.widthPx + x, NEAR, RED_RGB);
        buffer.markDrawn(rect.left, rect.top, rect.right, rect.bottom);
    }
}

function writeUnmarked(buffer: PixelFramebuffer): void {
    buffer.writeRgb(UNMARKED_Y * buffer.widthPx + UNMARKED_X, NEAR, GREEN_RGB);
}

function contentOf(buffer: PixelFramebuffer): number[][] {
    return [Array.from(buffer.toPixelFrame().rgba), Array.from(buffer.depth)];
}

function framebuffer(): PixelFramebuffer {
    const buffer = new PixelFramebuffer();
    buffer.beginFrame(SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X);
    return buffer;
}

describe("PixelFramebuffer", () => {
    test("begins a frame filled with the opaque background, at infinite depth, with a 1:2 screen unit", () => {
        const buffer = framebuffer();
        const frame = buffer.toPixelFrame();
        expect([frame.widthPx, frame.heightPx, frame.pixelsPerScreenUnitX, frame.pixelsPerScreenUnitY]).toEqual([4, 3, 8, 16]);
        expect(Array.from(frame.rgba.subarray(0, 4))).toEqual([0x10, 0x20, 0x30, 0xFF]);
        expect(Array.from(frame.rgba.subarray(frame.rgba.length - 4))).toEqual([0x10, 0x20, 0x30, 0xFF]);
        expect(buffer.depthAt(3, 2)).toBe(Number.POSITIVE_INFINITY);
    });

    test("writes pixels as RGBA bytes through the little-endian Uint32 view", () => {
        const buffer = framebuffer();
        buffer.writeRgb(1, NEAR, 0x123456);
        const frame = buffer.toPixelFrame();
        expect(Array.from(frame.rgba.subarray(4, 8))).toEqual([0x12, 0x34, 0x56, 0xFF]);
        expect(buffer.rgbAt(1, 0)).toBe(0x123456);
        expect(rgbOfPixel(pixelOfRgb(0xABCDEF))).toBe(0xABCDEF);
    });

    test("a write keeps the nearer pixel and wins ties", () => {
        const buffer = framebuffer();
        buffer.writeRgb(0, NEAR, RED_RGB);
        buffer.writeRgb(0, FAR, BLUE_RGB);
        expect(buffer.rgbAt(0, 0)).toBe(RED_RGB);
        buffer.writeRgb(0, NEAR, BLUE_RGB);
        expect(buffer.rgbAt(0, 0)).toBe(BLUE_RGB);
        expect(buffer.depthAt(0, 0)).toBe(NEAR);
    });

    test("a frontmost fill paints its rectangle over every depth, opaque and at the frontmost depth, like writes at that depth, and leaves the rest alone", () => {
        const filled = framebuffer(), written = framebuffer();
        for (const buffer of [filled, written]) buffer.writeRgb(FILL_LEFT + FILL_TOP * SIZE.widthPx, NEAR, BLUE_RGB);
        filled.fillFrontmostRgb(FILL_LEFT, FILL_TOP, FILL_RIGHT, FILL_BOTTOM, RED_RGB);
        for (let y = FILL_TOP; y < FILL_BOTTOM; y++) for (let x = FILL_LEFT; x < FILL_RIGHT; x++) written.writeRgb(y * SIZE.widthPx + x, FRONTMOST_DEPTH, RED_RGB);
        expect(Array.from(filled.toPixelFrame().rgba)).toEqual(Array.from(written.toPixelFrame().rgba));
        expect([filled.rgbAt(FILL_LEFT, FILL_TOP), filled.depthAt(FILL_LEFT, FILL_TOP), filled.rgbAt(FILL_RIGHT, FILL_TOP), filled.depthAt(FILL_LEFT, FILL_BOTTOM)])
            .toEqual([RED_RGB, FRONTMOST_DEPTH, BACKGROUND_RGB, Number.POSITIVE_INFINITY]);
    });

    test("blending mixes with the colour already there, skips invisible pixels and respects depth", () => {
        const buffer = framebuffer();
        buffer.writeRgb(0, FAR, 0x000000);
        buffer.blendRgb(0, NEAR, 0xFF8000, HALF);
        expect(buffer.rgbAt(0, 0)).toBe(0x804000);
        expect(buffer.depthAt(0, 0)).toBe(NEAR);
        buffer.blendRgb(0, FAR, RED_RGB, 1);
        expect(buffer.rgbAt(0, 0)).toBe(0x804000);
        buffer.blendRgb(1, NEAR, RED_RGB, 0);
        expect([buffer.rgbAt(1, 0), buffer.depthAt(1, 0)]).toEqual([BACKGROUND_RGB, Number.POSITIVE_INFINITY]);
        expect(mixRgb(0x000000, 0xFFFFFF, 1)).toBe(0xFFFFFF);
    });

    test("a transparent frame keeps the background colour at zero alpha, a write over it is opaque and a blend keeps its own alpha", () => {
        const buffer = new PixelFramebuffer();
        buffer.beginFrame(SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        buffer.writeRgb(0, NEAR, RED_RGB);
        buffer.blendRgb(1, NEAR, BLUE_RGB, HALF);
        const rgba = buffer.toPixelFrame().rgba;
        expect(Array.from(rgba.subarray(0, 4))).toEqual([0xFF, 0x00, 0x00, OPAQUE_ALPHA]);
        expect(Array.from(rgba.subarray(4, 8))).toEqual([0x00, 0x00, 0xFF, HALF_ALPHA]);
        expect(Array.from(rgba.subarray(rgba.length - 4))).toEqual([0x10, 0x20, 0x30, TRANSPARENT_ALPHA]);
        expect(buffer.rgbAt(3, 2)).toBe(BACKGROUND_RGB);
        buffer.beginFrame(SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X);
        expect(rgba[rgba.length - 1]).toBe(OPAQUE_ALPHA);
    });

    test("blending over a translucent pixel composites colour and alpha like source-over", () => {
        const buffer = new PixelFramebuffer();
        buffer.beginFrame(SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        buffer.blendRgb(0, NEAR, RED_RGB, HALF);
        buffer.blendRgb(0, NEAR, BLUE_RGB, HALF);
        const blendedAlpha = HALF + (HALF_ALPHA / OPAQUE_ALPHA) * (1 - HALF);
        expect(buffer.alphaAt(0, 0)).toBe(Math.round(blendedAlpha * OPAQUE_ALPHA));
        expect(buffer.rgbAt(0, 0)).toBe(mixRgb(RED_RGB, BLUE_RGB, HALF / blendedAlpha));
        buffer.blendRgb(0, NEAR, RED_RGB, 1);
        expect([buffer.rgbAt(0, 0), buffer.alphaAt(0, 0)]).toEqual([RED_RGB, OPAQUE_ALPHA]);
    });

    test("a new frame clears what the last frame drew back to the background at infinite depth, as a fresh frame would be", () => {
        const buffer = tiledFramebuffer();
        drawRects(buffer);
        buffer.beginFrame(TILED_SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        expect(contentOf(buffer)).toEqual(contentOf(tiledFramebuffer()));
    });

    test("a new frame of the same size and background clears only the tiles the last frame drew", () => {
        const buffer = tiledFramebuffer();
        drawRects(buffer);
        writeUnmarked(buffer);
        buffer.beginFrame(TILED_SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        expect([buffer.rgbAt(UNMARKED_X, UNMARKED_Y), buffer.rgbAt(DRAWN_RECTS[0].left, DRAWN_RECTS[0].top)]).toEqual([GREEN_RGB, BACKGROUND_RGB]);
    });

    test("a new background or size clears the whole frame", () => {
        const buffer = tiledFramebuffer();
        writeUnmarked(buffer);
        buffer.beginFrame(TILED_SIZE, OTHER_BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        expect(contentOf(buffer)).toEqual(contentOf(tiledFramebuffer(OTHER_BACKGROUND_RGB)));
        writeUnmarked(buffer);
        buffer.beginFrame(TILED_SIZE, OTHER_BACKGROUND_RGB, PIXELS_PER_UNIT_X);
        expect(buffer.alphaAt(UNMARKED_X, UNMARKED_Y)).toBe(OPAQUE_ALPHA);
        expect(buffer.rgbAt(UNMARKED_X, UNMARKED_Y)).toBe(OTHER_BACKGROUND_RGB);
        buffer.beginFrame(SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        buffer.beginFrame(TILED_SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        expect(contentOf(buffer)).toEqual(contentOf(tiledFramebuffer()));
    });

    test("a redraw clears its area to the background as a new frame would there, and leaves the rest as drawn", () => {
        const redrawn = tiledFramebuffer(), expected = tiledFramebuffer(), backgroundPixel = tiledFramebuffer().pixels[0];
        drawRects(redrawn);
        drawRects(expected);
        redrawn.beginRedraw(REDRAWN, BACKGROUND_RGB, TRANSPARENT_ALPHA);
        for (let y = REDRAWN.top; y < REDRAWN.bottom; y++) {
            expected.pixels.fill(backgroundPixel, y * expected.widthPx + REDRAWN.left, y * expected.widthPx + REDRAWN.right);
            expected.depth.fill(Number.POSITIVE_INFINITY, y * expected.widthPx + REDRAWN.left, y * expected.widthPx + REDRAWN.right);
        }
        expect(contentOf(redrawn)).toEqual(contentOf(expected));
        drawRects(redrawn);
        redrawn.beginFrame(TILED_SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        expect(contentOf(redrawn)).toEqual(contentOf(tiledFramebuffer()));
    });

    test("a redraw with another background leaves the next frame clearing the whole frame", () => {
        const buffer = tiledFramebuffer();
        buffer.beginRedraw(REDRAWN, OTHER_BACKGROUND_RGB, TRANSPARENT_ALPHA);
        buffer.beginFrame(TILED_SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X, TRANSPARENT_ALPHA);
        expect(contentOf(buffer)).toEqual(contentOf(tiledFramebuffer()));
    });

    test("a new size reallocates, the same size reuses the buffer", () => {
        const buffer = framebuffer();
        const before = buffer.toPixelFrame().rgba;
        buffer.beginFrame(SIZE, BACKGROUND_RGB, PIXELS_PER_UNIT_X);
        expect(buffer.toPixelFrame().rgba).toBe(before);
        buffer.beginFrame({widthPx: 2, heightPx: 5}, BACKGROUND_RGB, 1);
        const resized = buffer.toPixelFrame();
        expect([resized.widthPx, resized.heightPx, resized.rgba.length, resized.pixelsPerScreenUnitY]).toEqual([2, 5, 40, 2]);
    });
});
