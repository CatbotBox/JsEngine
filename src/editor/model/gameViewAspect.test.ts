import {describe, expect, test} from "../../engine/testing/harness";
import {fittedAspectRect} from "./gameViewAspect";

const WIDESCREEN = 16 / 9;

describe("game view aspect", () => {
    test("a wide area letterboxes left and right, a tall one top and bottom, both centred", () => {
        expect(fittedAspectRect(1000, 360, WIDESCREEN)).toEqual({left: 180, top: 0, width: 640, height: 360});
        expect(fittedAspectRect(640, 1000, WIDESCREEN)).toEqual({left: 0, top: 320, width: 640, height: 360});
    });

    test("an empty area or a broken ratio gives an empty frame", () => {
        expect(fittedAspectRect(0, 400, WIDESCREEN)).toEqual({left: 0, top: 0, width: 0, height: 0});
        expect(fittedAspectRect(400, 400, Number.NaN)).toEqual({left: 0, top: 0, width: 0, height: 0});
    });
});
