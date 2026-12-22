import {describe, expect, test} from "@jsengine/engine/testing";
import {fittedPicture} from "./uiPictures";

const SMALL = {sizeX: 72, sizeY: 36};
const LARGE = {sizeX: 150, sizeY: 75};
const PICTURES = [SMALL, LARGE];

describe("fittedPicture", () => {
    test("shows the largest picture that fits at its own pixels", () => {
        expect(fittedPicture(PICTURES, 160)).toEqual({picture: LARGE, widthPx: 150, heightPx: 75});
        expect(fittedPicture(PICTURES, 120)).toEqual({picture: SMALL, widthPx: 72, heightPx: 36});
    });

    test("lets a picture stand out a little rather than fall to a smaller one", () => {
        expect(fittedPicture(PICTURES, 140).picture).toBe(LARGE);
    });

    test("enlarges the largest picture by whole times only", () => {
        expect(fittedPicture(PICTURES, 320)).toEqual({picture: LARGE, widthPx: 300, heightPx: 150});
    });

    test("shrinks the smallest picture when none fits", () => {
        expect(fittedPicture(PICTURES, 36)).toEqual({picture: SMALL, widthPx: 36, heightPx: 18});
    });
});
