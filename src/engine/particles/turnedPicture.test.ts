import {Color} from "../rendering/color";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {describe, expect, test} from "../testing/harness";
import {drawTurnsOf, turnedPicture} from "./turnedPicture";

const QUARTER_TURN_RAD = Math.PI / 2;
const LINE = SpriteImage.fromPattern(["ab"], {a: Color.hex("#110000"), b: Color.hex("#000022")});
const RGBA_BYTES = 4;

function redAndBlueOf({rgba}: SpriteImage): number[][] {
    return Array.from({length: rgba.length / RGBA_BYTES}, (_, pixel) => [rgba[pixel * RGBA_BYTES], rgba[pixel * RGBA_BYTES + 2]]);
}

describe("turnedPicture", () => {
    test("a picture turns clockwise on screen, keeps its size, and equal turns share one copy", () => {
        const down = turnedPicture(LINE, QUARTER_TURN_RAD), pixels = redAndBlueOf(down), red = pixels.findIndex(([value]) => value > 0), blue = pixels.findIndex(([, value]) => value > 0);
        expect([blue - red, pixels.filter(([r, b]) => r + b > 0).length]).toEqual([down.sizeX, 2]);
        expect(turnedPicture(LINE, QUARTER_TURN_RAD - 4 * Math.PI)).toBe(down);
        expect(turnedPicture(LINE, 0)).toBe(LINE);
    });

    test("a picture whose turns are drawn shows the drawings instead of copies, each drawn once", () => {
        const plain = SpriteImage.solid(1, 1, Color.hex("#ffffff")), drawnRad: number[] = [];
        drawTurnsOf(plain, angleRad => {
            drawnRad.push(angleRad);
            return LINE;
        });
        expect([turnedPicture(plain, QUARTER_TURN_RAD), turnedPicture(plain, QUARTER_TURN_RAD), turnedPicture(plain, 0)]).toEqual([LINE, LINE, plain]);
        expect(drawnRad).toEqual([QUARTER_TURN_RAD]);
    });
});
