import {describe, expect, test} from "@jsengine/engine/testing";
import {imageHeightUnits, imageWidthUnits} from "@jsengine/engine/ui";
import {TitleLogoImage} from "./titleLogoImage";

const LOGO_LINES = ["██ █", " █  "];
const RGBA_BYTES = 4;
const ALPHA_OFFSET = 3;
const OPAQUE = 255;
const BLOCK = "#";
const GAP = ".";

function blockRowsOf(lines: readonly string[]): string[] {
    const image = new TitleLogoImage().of(lines), rows: string[] = [];
    for (let y = 0; y < image.sizeY; y++) {
        let row = "";
        for (let x = 0; x < image.sizeX; x++) row += image.rgba[(y * image.sizeX + x) * RGBA_BYTES + ALPHA_OFFSET] === OPAQUE ? BLOCK : GAP;
        rows.push(row);
    }
    return rows;
}

describe("TitleLogoImage", () => {
    test("draws one opaque block per █ and leaves the spaces clear, covering the text's columns and rows", () => {
        const image = new TitleLogoImage().of(LOGO_LINES);
        expect([imageWidthUnits(image.sizeX), imageHeightUnits(image.sizeY)]).toEqual([LOGO_LINES[0].length, LOGO_LINES.length]);
        expect(blockRowsOf(LOGO_LINES)).toEqual(["##.#", "##.#", ".#..", ".#.."]);
    });

    test("keeps the image while the lines stay the same and rebuilds it for new lines", () => {
        const images = new TitleLogoImage(), first = images.of(LOGO_LINES);
        expect(images.of(LOGO_LINES)).toBe(first);
        expect(images.of([...LOGO_LINES]) === first).toBe(false);
    });
});
