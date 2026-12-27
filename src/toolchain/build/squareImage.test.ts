import {Color} from "../../engine/rendering/color";
import {describe, expect, test} from "../../engine/testing/harness";
import {centredOnSquare, onOpaqueBackground, resizedSquare} from "./squareImage";
import type {SquareImage} from "./squareImage";

const RED = [255, 0, 0, 255], GREEN = [0, 255, 0, 255], CLEAR_GREEN = [0, 255, 0, 0], HALF_RED = [255, 0, 0, 128], CLEAR = [0, 0, 0, 0];
const BACKGROUND_COLOR = Color.hex("#05070b");
const BACKGROUND = [5, 7, 11, 255];

function image(...pixels: readonly (readonly number[])[]): SquareImage {
    return {sizePx: Math.sqrt(pixels.length), rgba: new Uint8Array(pixels.flat())};
}

function pixelsOf({rgba}: SquareImage): number[][] {
    return Array.from({length: rgba.length / 4}, (_, index) => [...rgba.subarray(index * 4, index * 4 + 4)]);
}

describe("square images", () => {
    test("shrinking averages every source pixel by the area it covers", () => {
        expect(pixelsOf(resizedSquare(image(RED, GREEN, GREEN, RED), 1))).toEqual([[128, 128, 0, 255]]);
        const thirds = resizedSquare(image(RED, RED, GREEN, RED, RED, GREEN, RED, RED, GREEN), 2);
        expect(pixelsOf(thirds)).toEqual([RED, [85, 170, 0, 255], RED, [85, 170, 0, 255]]);
    });

    test("the colour of clear pixels does not bleed into the others", () => {
        expect(pixelsOf(resizedSquare(image(RED, CLEAR_GREEN, RED, CLEAR_GREEN), 1))).toEqual([HALF_RED]);
        expect(pixelsOf(resizedSquare(image(CLEAR_GREEN, CLEAR_GREEN, CLEAR_GREEN, CLEAR_GREEN), 1))).toEqual([CLEAR]);
    });

    test("growing keeps the rows and columns in place", () => {
        expect(pixelsOf(resizedSquare(image(RED, GREEN, CLEAR, RED), 4))).toEqual([
            RED, RED, GREEN, GREEN,
            RED, RED, GREEN, GREEN,
            CLEAR, CLEAR, RED, RED,
            CLEAR, CLEAR, RED, RED,
        ]);
    });

    test("an image is drawn in the middle of an opaque square", () => {
        const drawn = pixelsOf(centredOnSquare(image(RED), 3, BACKGROUND_COLOR));
        expect(drawn.map((pixel, index) => index === 4 ? pixel : BACKGROUND)).toEqual(drawn);
        expect(drawn[4]).toEqual(RED);
        expect(pixelsOf(onOpaqueBackground(image(HALF_RED), BACKGROUND_COLOR))).toEqual([[130, 3, 5, 255]]);
    });
});
