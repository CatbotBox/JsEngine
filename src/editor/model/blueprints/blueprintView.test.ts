import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintView} from "./blueprintView";

const CELL_SCALE = {x: 0.1, y: 0.05};
const VIEW_SIZE = {width: 80, height: 20};

describe("the blueprint view", () => {
    test("UI and graph points convert both ways through the origin and the scale", () => {
        const view = new BlueprintView(CELL_SCALE);
        view.setOrigin({x: 100, y: 40});
        expect(view.toGraph({x: 8, y: 2})).toEqual({x: 180, y: 80});
        expect(view.toUi({x: 180, y: 80})).toEqual({x: 8, y: 2});
    });

    test("panning moves the graph with the pointer", () => {
        const view = new BlueprintView(CELL_SCALE);
        const under = view.toGraph({x: 10, y: 5});
        view.panBy(4, 2);
        expect(view.toGraph({x: 14, y: 7})).toEqual(under);
    });

    test("framing centres the given rects, and nothing to frame leaves the view", () => {
        const view = new BlueprintView(CELL_SCALE);
        view.frame([{x: 0, y: 0, width: 200, height: 100}, {x: 400, y: 200, width: 200, height: 100}], VIEW_SIZE);
        expect(view.centreOf(VIEW_SIZE)).toEqual({x: 300, y: 150});
        view.frame([], VIEW_SIZE);
        expect(view.centreOf(VIEW_SIZE)).toEqual({x: 300, y: 150});
    });
});
