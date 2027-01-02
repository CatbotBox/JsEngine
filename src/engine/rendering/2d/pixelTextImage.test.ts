import {describe, expect, test} from "../../testing/harness";
import {Color} from "../color";
import {pixelTextImage} from "./pixelTextImage";
import type {SpriteImage} from "./spriteImage";

const LOOK = {color: Color.hex("#ffffff"), outlineColor: Color.hex("#102030"), pixelsPerUnit: 6};
const RGBA_BYTES = 4;
const LETTERS = new Map([["255,255,255,255", "#"], ["16,32,48,255", "o"], ["0,0,0,0", "."]]);

function rowsOf({sizeX, sizeY, rgba}: SpriteImage): string[] {
    return Array.from({length: sizeY}, (_, y) => Array.from({length: sizeX}, (_, x) => LETTERS.get(rgba.slice((y * sizeX + x) * RGBA_BYTES, (y * sizeX + x + 1) * RGBA_BYTES).join()) ?? "?").join(""));
}

describe("pixelTextImage", () => {
    test("a letter takes only the columns it lights and has an outline all around", () => {
        expect(rowsOf(pixelTextImage("l", LOOK))).toEqual([
            "ooooo.",
            "o###o.",
            "o###o.",
            "oo##o.",
            ".o##o.",
            ".o##o.",
            ".o##o.",
            ".o##o.",
            ".o##o.",
            ".o##o.",
            ".o##o.",
            ".o##o.",
            "oo##oo",
            "o####o",
            "o####o",
            "oooooo",
            "......",
            "......",
        ]);
    });

    test("letters stand one pixel apart, a space is narrow, and the size in the world follows from the pixels for one unit", () => {
        const width = (text: string): number => pixelTextImage(text, LOOK).sizeX - 2;
        expect(width("ll")).toBe(2 * width("l") + 1);
        expect(width("l l")).toBe(2 * width("l") + 1 + 3 + 1);
        expect(pixelTextImage("l", LOOK).heightUnits).toBe(3);
        expect(width("")).toBe(0);
    });
});
