import {Random} from "../../engine/math";
import {describe, expect, test} from "../../engine/testing/harness";
import {areaWithoutHoles, clipPathOf} from "./areaWithoutHoles";
import type {TouchOverlayRect} from "./touchControlsDom";

const WIDTH = 40;
const HEIGHT = 30;
const SEED = 3;
const ROUNDS = 200;
const MOST_HOLES = 6;
const MIDDLE = 0.5;

function covers({left, top, width, height}: TouchOverlayRect, x: number, y: number): boolean {
    return x > left && y > top && x < left + width && y < top + height;
}

describe("the area of a stick around the interface", () => {
    test("is the whole area without the interface, and nothing under an interface that fills it", () => {
        expect(areaWithoutHoles(WIDTH, HEIGHT, [])).toEqual([{left: 0, top: 0, width: WIDTH, height: HEIGHT}]);
        expect(areaWithoutHoles(WIDTH, HEIGHT, [{left: -5, top: -5, width: 100, height: 100}])).toEqual([]);
        expect(clipPathOf([])).toBe('path("M0 0Z")');
        expect(clipPathOf([{left: 1, top: 2, width: 3, height: 4}])).toBe('path("M1 2h3v4h-3Z")');
    });

    test("holds every place outside all holes exactly once and none inside one, however the holes overlap", () => {
        const random = new Random(SEED), edge = (size: number): number => random.indexBelow(size + 10) - 5;
        for (let round = 0; round < ROUNDS; round++) {
            const holes = Array.from({length: random.indexBelow(MOST_HOLES + 1)}, () => ({left: edge(WIDTH), top: edge(HEIGHT), width: 1 + random.indexBelow(20), height: 1 + random.indexBelow(15)})), area = areaWithoutHoles(WIDTH, HEIGHT, holes);
            for (let y = MIDDLE; y < HEIGHT; y++) for (let x = MIDDLE; x < WIDTH; x++) {
                if (area.filter(rect => covers(rect, x, y)).length !== (holes.some(hole => covers(hole, x, y)) ? 0 : 1)) throw new Error(`round ${round}: the place ${x}, ${y} is wrong`);
            }
        }
    });
});
