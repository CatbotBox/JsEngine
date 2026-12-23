import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {describe, expect, test} from "@jsengine/engine/testing";
import {BoardSide} from "../components";
import {boardPicture} from "./boardPicture";

const SOURCE_PX = 4;
const CORNER_PX = 1;
const PIXELS_PER_UNIT = 3;
const RGBA_BYTES = 4;
const WIDTH_PX = 7;
const HEIGHT_PX = 5;

function numberedSource(): SpriteImage {
    const rgba = new Uint8Array(SOURCE_PX * SOURCE_PX * RGBA_BYTES);
    for (let pixel = 0; pixel < SOURCE_PX * SOURCE_PX; pixel++) rgba[pixel * RGBA_BYTES] = pixel;
    return SpriteImage.fromPixels(SOURCE_PX, SOURCE_PX, rgba, PIXELS_PER_UNIT);
}

function rowsOf({sizeX, sizeY, rgba}: SpriteImage): number[][] {
    return Array.from({length: sizeY}, (_, y) => Array.from({length: sizeX}, (_, x) => rgba[(y * sizeX + x) * RGBA_BYTES]));
}

describe("board pictures", () => {
    test("keep their corners and repeat their middle at any size", () => {
        expect(rowsOf(boardPicture(numberedSource(), BoardSide.Whole, CORNER_PX, WIDTH_PX, HEIGHT_PX))).toEqual([
            [0, 1, 2, 1, 2, 1, 3],
            [4, 5, 6, 5, 6, 5, 7],
            [8, 9, 10, 9, 10, 9, 11],
            [4, 5, 6, 5, 6, 5, 7],
            [12, 13, 14, 13, 14, 13, 15],
        ]);
    });

    test("cut into sides that fit together around an empty middle", () => {
        const side = (which: BoardSide) => rowsOf(boardPicture(numberedSource(), which, CORNER_PX, WIDTH_PX, HEIGHT_PX));
        expect(side(BoardSide.Top)).toEqual([[0, 1, 2, 1, 2, 1, 3]]);
        expect(side(BoardSide.Bottom)).toEqual([[12, 13, 14, 13, 14, 13, 15]]);
        expect(side(BoardSide.Left)).toEqual([[4], [8], [4]]);
        expect(side(BoardSide.Right)).toEqual([[7], [11], [7]]);
    });

    test("keep the pixel size of the picture they are cut from", () => {
        expect(boardPicture(numberedSource(), BoardSide.Whole, CORNER_PX, WIDTH_PX, HEIGHT_PX).pixelsPerUnit).toBe(PIXELS_PER_UNIT);
    });
});
