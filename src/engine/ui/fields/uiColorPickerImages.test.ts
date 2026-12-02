import {describe, expect, test} from "../../testing/harness";
import type {SpriteImage} from "../../rendering/2d/spriteImage";
import {sampleFraction} from "./uiColorPickerAxis";
import {UiHueStripImage, UiSaturationBrightnessImage} from "./uiColorPickerImages";
import type {UiColorMarkerColors, UiColorPickerLayout} from "./uiColorPickerImages";
import {rgbOfHsv} from "./uiColorValue";

const RGBA_BYTES = 4;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const OPAQUE = 255;
const RED = 0xFF0000;
const WHITE = 0xFFFFFF;
const BLACK = 0x000000;
const DARK_MARKER = 0x101010;
const LIGHT_MARKER = 0xF0F0F0;
const MARKERS: UiColorMarkerColors = {markerDark: DARK_MARKER, markerLight: LIGHT_MARKER};
const RED_HUE = 0;
const CYAN_HUE = 0.5;
const CELL_SQUARE: UiColorPickerLayout = {widthUnits: 4, heightUnits: 2, samplesPerUnitX: 1, samplesPerUnitY: 2};
const PIXEL_SQUARE: UiColorPickerLayout = {widthUnits: 2, heightUnits: 1, samplesPerUnitX: 8, samplesPerUnitY: 16};
const CELL_STRIP: UiColorPickerLayout = {widthUnits: 1, heightUnits: 3, samplesPerUnitX: 1, samplesPerUnitY: 2};
const CELL_SQUARE_SIDE = 4;
const PIXEL_SQUARE_SIDE = 16;
const STRIP_ROWS = 6;
const MARKED_CYAN_ROW = 2;
const DISTINCT_UNITS_ACROSS = 2;

function pixelAt(image: SpriteImage, x: number, y: number): number {
    const byte = (y * image.sizeX + x) * RGBA_BYTES;
    return (image.rgba[byte] << RED_SHIFT) | (image.rgba[byte + 1] << GREEN_SHIFT) | image.rgba[byte + 2];
}

function rowOf(image: SpriteImage, y: number): number[] {
    return Array.from({length: image.sizeX}, (_, x) => pixelAt(image, x, y));
}

function alphas(image: SpriteImage): number[] {
    return Array.from({length: image.sizeX * image.sizeY}, (_, pixel) => image.rgba[pixel * RGBA_BYTES + RGBA_BYTES - 1]);
}

describe("colour picker images", () => {
    test("at cell density the square has one sample per column and two per row, white to the hue across the top and black along the bottom", () => {
        const image = new UiSaturationBrightnessImage().imageFor(CELL_SQUARE, RED_HUE, 0, 0, MARKERS);
        expect([image.sizeX, image.sizeY]).toEqual([CELL_SQUARE_SIDE, CELL_SQUARE_SIDE]);
        expect([pixelAt(image, 0, 0), pixelAt(image, CELL_SQUARE_SIDE - 1, 0)]).toEqual([WHITE, RED]);
        expect(rowOf(image, CELL_SQUARE_SIDE - 1).slice(DISTINCT_UNITS_ACROSS)).toEqual([BLACK, BLACK]);
        expect(alphas(image).every(alpha => alpha === OPAQUE)).toBe(true);
    });

    test("the square's marker rings the chosen saturation and brightness in a colour that contrasts with it", () => {
        const image = new UiSaturationBrightnessImage().imageFor(CELL_SQUARE, RED_HUE, 1, 1, MARKERS);
        const ring = [[2, 0], [2, 1], [3, 1]].map(([x, y]) => pixelAt(image, x, y));
        expect(ring).toEqual(ring.map(() => LIGHT_MARKER));
        expect([pixelAt(image, 0, 0), pixelAt(image, 3, 0), pixelAt(image, 3, 2)]).toEqual([WHITE, RED, rgbOfHsv(RED_HUE, 1, 0.25)]);
        const onWhite = new UiSaturationBrightnessImage().imageFor(CELL_SQUARE, RED_HUE, 0, 1, MARKERS);
        expect([pixelAt(onWhite, 0, 0), pixelAt(onWhite, 1, 0), pixelAt(onWhite, 0, 1), pixelAt(onWhite, 1, 1)]).toEqual([WHITE, DARK_MARKER, DARK_MARKER, DARK_MARKER]);
    });

    test("at pixel density the square has a sample per framebuffer pixel, so a row shades within each unit", () => {
        const image = new UiSaturationBrightnessImage().imageFor(PIXEL_SQUARE, RED_HUE, 0, 0, MARKERS);
        expect([image.sizeX, image.sizeY]).toEqual([PIXEL_SQUARE_SIDE, PIXEL_SQUARE_SIDE]);
        expect(new Set(rowOf(image, 0)).size).toBeGreaterThan(PIXEL_SQUARE_SIDE / DISTINCT_UNITS_ACROSS);
    });

    test("the hue strip runs from red through the hues back to red, with a contrasting line at the chosen hue", () => {
        const image = new UiHueStripImage().imageFor(CELL_STRIP, CYAN_HUE, MARKERS);
        expect([image.sizeX, image.sizeY]).toEqual([1, STRIP_ROWS]);
        const column = Array.from({length: STRIP_ROWS}, (_, y) => pixelAt(image, 0, y));
        const expected = column.map((_, y) => rgbOfHsv(sampleFraction(y, CELL_STRIP.samplesPerUnitY, CELL_STRIP.heightUnits), 1, 1));
        expected[MARKED_CYAN_ROW] = DARK_MARKER;
        expect(column).toEqual(expected);
        expect([column[0], column[STRIP_ROWS - 1]]).toEqual([RED, RED]);
    });

    test("an image is rebuilt only when its hue, marker or size changes", () => {
        const square = new UiSaturationBrightnessImage();
        const first = square.imageFor(CELL_SQUARE, RED_HUE, 1, 1, MARKERS);
        expect(square.imageFor(CELL_SQUARE, RED_HUE, 1, 1, MARKERS)).toBe(first);
        const moved = square.imageFor(CELL_SQUARE, RED_HUE, 0, 1, MARKERS);
        const recoloured = square.imageFor(CELL_SQUARE, CYAN_HUE, 0, 1, MARKERS);
        const resized = square.imageFor(PIXEL_SQUARE, CYAN_HUE, 0, 1, MARKERS);
        expect(new Set([first, moved, recoloured, resized]).size).toBe(4);
        const strip = new UiHueStripImage();
        const stripImage = strip.imageFor(CELL_STRIP, CYAN_HUE, MARKERS);
        expect([strip.imageFor(CELL_STRIP, CYAN_HUE, MARKERS) === stripImage, strip.imageFor(CELL_STRIP, RED_HUE, MARKERS) === stripImage]).toEqual([true, false]);
    });
});
