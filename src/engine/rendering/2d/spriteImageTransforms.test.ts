import {Color} from "../color";
import {describe, expect, test} from "../../testing/harness";
import {SpriteImage} from "./spriteImage";
import {mirroredSpriteImageX, spriteImageRegion} from "./spriteImageTransforms";

const RGBA_BYTES = 4;
const GRID_WIDTH = 4;
const GRID_HEIGHT = 3;
const OPAQUE_ALPHA = 255;
const PIXELS_PER_UNIT = 2;

function gridImage(): SpriteImage {
    const rgba = new Uint8Array(GRID_WIDTH * GRID_HEIGHT * RGBA_BYTES);
    for (let y = 0; y < GRID_HEIGHT; y++) {
        for (let x = 0; x < GRID_WIDTH; x++) {
            const i = (y * GRID_WIDTH + x) * RGBA_BYTES;
            rgba[i] = x;
            rgba[i + 1] = y;
            rgba[i + 3] = OPAQUE_ALPHA;
        }
    }
    return SpriteImage.fromPixels(GRID_WIDTH, GRID_HEIGHT, rgba);
}

function pixelCoordinates(image: SpriteImage): string[] {
    const coordinates: string[] = [];
    for (let i = 0; i < image.rgba.length; i += RGBA_BYTES) coordinates.push(`${image.rgba[i]},${image.rgba[i + 1]}`);
    return coordinates;
}

describe("spriteImageRegion", () => {
    test("copies the rectangle row by row into a new image without a path or pattern", () => {
        const region = spriteImageRegion(gridImage(), 1, 1, 2, 2);
        expect([region.sizeX, region.sizeY]).toEqual([2, 2]);
        expect(pixelCoordinates(region)).toEqual(["1,1", "2,1", "1,2", "2,2"]);
        expect(region.sourcePath).toBeUndefined();
        expect(region.pattern).toBeUndefined();
        expect(Object.isFrozen(region)).toBe(true);
        expect(pixelCoordinates(spriteImageRegion(gridImage(), 0, 0, GRID_WIDTH, GRID_HEIGHT))).toEqual(pixelCoordinates(gridImage()));
    });

    test("a region of a pattern image has no pattern", () => {
        const image = SpriteImage.fromPatternSource({rows: ["##"], palette: [{char: "#", rgb: Color.hex("#ff0000")}]}, "sprites/pair.pattern.json");
        const region = spriteImageRegion(image, 1, 0, 1, 1);
        expect(region.pattern).toBeUndefined();
        expect(region.sourcePath).toBeUndefined();
    });

    test("throws naming the rectangle and the image size when it is not a whole rectangle inside the image", () => {
        const image = gridImage();
        const message = (x: number, y: number, width: number, height: number) =>
            `spriteImageRegion: the rectangle x ${x}, y ${y}, ${width}x${height} must be whole numbers with a size of at least 1 inside the ${GRID_WIDTH}x${GRID_HEIGHT} image`;
        expect(() => spriteImageRegion(image, 3, 0, 2, 1)).toThrow(message(3, 0, 2, 1));
        expect(() => spriteImageRegion(image, 0, 2, 1, 2)).toThrow(message(0, 2, 1, 2));
        expect(() => spriteImageRegion(image, -1, 0, 1, 1)).toThrow(message(-1, 0, 1, 1));
        expect(() => spriteImageRegion(image, 0, 0, 0, 1)).toThrow(message(0, 0, 0, 1));
        expect(() => spriteImageRegion(image, 0, 0, 1, 0)).toThrow(message(0, 0, 1, 0));
        expect(() => spriteImageRegion(image, 0.5, 0, 1, 1)).toThrow(message(0.5, 0, 1, 1));
    });
});

describe("mirroredSpriteImageX", () => {
    test("reverses every row and keeps the size", () => {
        const mirrored = mirroredSpriteImageX(gridImage());
        expect([mirrored.sizeX, mirrored.sizeY]).toEqual([GRID_WIDTH, GRID_HEIGHT]);
        expect(pixelCoordinates(mirrored)).toEqual(["3,0", "2,0", "1,0", "0,0", "3,1", "2,1", "1,1", "0,1", "3,2", "2,2", "1,2", "0,2"]);
        expect(mirrored.sourcePath).toBeUndefined();
        expect(mirrored.pattern).toBeUndefined();
        expect(pixelCoordinates(mirroredSpriteImageX(mirrored))).toEqual(pixelCoordinates(gridImage()));
    });
});

describe("pixels per unit", () => {
    test("a region and a mirror image keep the source's pixels per unit", () => {
        const fine = SpriteImage.fromPixels(GRID_WIDTH, GRID_HEIGHT, gridImage().rgba, PIXELS_PER_UNIT);
        expect(spriteImageRegion(fine, 1, 0, 2, 1).pixelsPerUnit).toBe(PIXELS_PER_UNIT);
        expect(mirroredSpriteImageX(fine).pixelsPerUnit).toBe(PIXELS_PER_UNIT);
    });
});
