import {describe, expect, test} from "../../testing/harness";
import {Vec, Vec4} from "../../math/types/vec";
import {LocalToWorld} from "../../translation/localToWorld";
import {ScreenProjectedBounds} from "./screenProjectedBounds";

const SCREEN_WIDTH = 200;
const SCREEN_HEIGHT = 100;
const FOCAL_LENGTH = 100;
const SQUARE_CELLS = 1;
const TALL_CELLS = 2;
const ORTHOGRAPHIC: number | undefined = undefined;

function projector(focalLength: number | undefined, cellRatio: number = SQUARE_CELLS, view = LocalToWorld.identity()): ScreenProjectedBounds {
    const projected = new ScreenProjectedBounds();
    projected.begin(view, focalLength, cellRatio, SCREEN_WIDTH, SCREEN_HEIGHT);
    return projected;
}

type Box = readonly [xMin: number, yMin: number, zMin: number, xMax: number, yMax: number, zMax: number];
const FOUR_FORWARD = LocalToWorld.fromTRS(LocalToWorld.identity(), Vec.alloc3(0, 0, 4), Vec4.alloc(0, 0, 0, 1), Vec.alloc3(1, 1, 1));
const HIDDEN = undefined;

const BOXES: readonly (readonly [string, ScreenProjectedBounds, Box, readonly number[] | undefined])[] = [
    ["a box in front spans the screen rectangle of its nearest corners", projector(FOCAL_LENGTH), [-1, -1, 4, 1, 1, 5], [50, 50]],
    ["a box straddling the near plane is clipped to the screen", projector(FOCAL_LENGTH), [-1, -1, -1, 1, 1, 2], [SCREEN_WIDTH, SCREEN_HEIGHT]],
    ["a box behind the camera is hidden", projector(FOCAL_LENGTH), [-1, -1, -5, 1, 1, -4], HIDDEN],
    ["a box off to the side is hidden", projector(FOCAL_LENGTH), [50, -1, 4, 52, 1, 5], HIDDEN],
    ["a box off the top is hidden", projector(FOCAL_LENGTH), [-1, 30, 4, 1, 32, 5], HIDDEN],
    ["without a focal length one unit is one pixel, stretched horizontally by the cell ratio", projector(ORTHOGRAPHIC, TALL_CELLS), [-10, -5, 1, 10, 5, 2], [40, 10]],
    ["the view matrix moves the box into view space first", projector(FOCAL_LENGTH, SQUARE_CELLS, FOUR_FORWARD), [-1, -1, 0, 1, 1, 1], [50, 50]],
];

describe("ScreenProjectedBounds", () => {
    for (const [name, projected, box, size] of BOXES) {
        test(name, () => {
            expect(projected.project(...box)).toBe(size !== HIDDEN);
            if (size !== HIDDEN) expect([projected.width, projected.height]).toEqual([...size]);
        });
    }
});
