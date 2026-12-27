import {describe, expect, test} from "../../../engine/testing/harness";
import {finerSpriteImage} from "../../../engine/testing/finerSpriteImage";
import {Color} from "../../../engine/rendering/color";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {imageAtOnePixelPerUnit} from "./spriteUnitImages";

const PIXELS_PER_UNIT = 2;
const CLEAR = [0, 0, 0, 0];
const RED = [200, 0, 0, 255];
const BLUE = [0, 0, 100, 255];
const FAINT = [255, 255, 255, 100];

function imageOf(width: number, height: number, pixels: readonly (readonly number[])[], pixelsPerUnit: number): SpriteImage {
    return SpriteImage.fromPixels(width, height, Uint8Array.from(pixels.flat()), pixelsPerUnit);
}

describe("imageAtOnePixelPerUnit", () => {
    test("an image at one pixel per unit is itself", () => {
        const image = SpriteImage.solid(2, 1, Color.hex("#123456"));
        expect(imageAtOnePixelPerUnit(image)).toBe(image);
    });

    test("an image drawn finer comes back at one pixel per unit, computed once", () => {
        const plain = SpriteImage.fromPattern(["r b", " rb"], {r: Color.hex("#ff0000"), b: Color.hex("#0000ff")});
        const fine = finerSpriteImage(plain, PIXELS_PER_UNIT), unit = imageAtOnePixelPerUnit(fine);
        expect([unit.sizeX, unit.sizeY]).toEqual([plain.sizeX, plain.sizeY]);
        expect([...unit.rgba]).toEqual([...plain.rgba]);
        expect(imageAtOnePixelPerUnit(fine)).toBe(unit);
    });

    test("a unit shows the average of its pixels, with clear pixels thinning it without darkening it", () => {
        const unit = imageAtOnePixelPerUnit(imageOf(4, 2, [RED, BLUE, RED, RED, BLUE, RED, RED, CLEAR], PIXELS_PER_UNIT));
        expect([...unit.rgba]).toEqual([100, 0, 50, 255, 200, 0, 0, 191]);
    });

    test("a mostly transparent unit is left clear", () => {
        const unit = imageAtOnePixelPerUnit(imageOf(6, 2, [RED, CLEAR, RED, RED, FAINT, FAINT, CLEAR, CLEAR, CLEAR, CLEAR, FAINT, FAINT], PIXELS_PER_UNIT));
        expect([...unit.rgba]).toEqual([...CLEAR, 200, 0, 0, 128, ...CLEAR]);
    });

    test("an image smaller than a unit still fills one, and a fractional density rounds to whole units", () => {
        const speck = imageAtOnePixelPerUnit(imageOf(1, 1, [RED], PIXELS_PER_UNIT));
        expect([speck.sizeX, speck.sizeY, ...speck.rgba]).toEqual([1, 1, ...RED]);
        const uneven = imageAtOnePixelPerUnit(imageOf(4, 1, [RED, RED, RED, RED], 1.5));
        expect([uneven.sizeX, uneven.sizeY]).toEqual([3, 1]);
        expect([...uneven.rgba]).toEqual([...RED, ...RED, ...RED]);
    });
});
