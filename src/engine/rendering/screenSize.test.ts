import {describe, expect, test} from "../testing/harness";
import {Vec, Vec2} from "../math/types/vec";
import {ScreenSize} from "./screenSize";

describe("ScreenSize", () => {
    test("xy copies the size it is given and reads as x and y", () => {
        const size = new ScreenSize(), given = Vec2.alloc(80, 24);
        size.xy = given;
        Vec.setX(given, 1);
        expect([size.x, size.y]).toEqual([80, 24]);
        size.y = 30;
        expect(Vec.toArray(size.xy)).toEqual([80, 30]);
    });
});
