import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintView} from "./blueprintView";
import {evenZoom, UNZOOMED} from "./blueprintZoom";

const CELL_SCALE = {x: 0.1, y: 0.05};
const VIEW_SIZE = {width: 80, height: 20};

describe("the blueprint view", () => {
    test("UI and graph points convert both ways through the origin and the scale", () => {
        const view = new BlueprintView(CELL_SCALE);
        view.setOrigin({x: 100, y: 40});
        expect(view.toGraph({x: 8, y: 2})).toEqual({x: 180, y: 80});
        expect(view.toUi({x: 180, y: 80})).toEqual({x: 8, y: 2});
    });

    test("framing centres the given rects, and nothing to frame leaves the view", () => {
        const view = new BlueprintView(CELL_SCALE);
        view.frame([{x: 0, y: 0, width: 200, height: 100}, {x: 400, y: 200, width: 200, height: 100}], VIEW_SIZE);
        expect(view.centreOf(VIEW_SIZE)).toEqual({x: 300, y: 150});
        view.frame([], VIEW_SIZE);
        expect(view.centreOf(VIEW_SIZE)).toEqual({x: 300, y: 150});
    });

    test("zooming about a point keeps the graph point under it and multiplies the scale by the shown zoom", () => {
        const view = new BlueprintView(CELL_SCALE);
        view.setOrigin({x: 100, y: 40});
        const under = view.toGraph({x: 8, y: 2});
        view.zoomAbout(0.5, {x: 0.5, y: UNZOOMED}, {x: 8, y: 2});
        expect([view.zoom, view.scale, view.toGraph({x: 8, y: 2}), view.toUi(under)]).toEqual([0.5, {x: 0.05, y: 0.05}, under, {x: 8, y: 2}]);
    });

    test("a view within a layer drawn at the content zoom gives points in that layer's own units, and fits measures a rect at a shown zoom", () => {
        const view = new BlueprintView(CELL_SCALE);
        view.zoomAbout(0.5, evenZoom(0.5), {x: 10, y: 4});
        const layer = view.within(0.5), point = {x: 260, y: 120};
        expect([layer.scale, layer.toUi(point), view.within(UNZOOMED).toUi(point)]).toEqual([CELL_SCALE, {x: view.toUi(point).x * 2, y: view.toUi(point).y * 2}, view.toUi(point)]);
        expect([view.fits({x: 0, y: 0, width: 800, height: 400}, VIEW_SIZE, evenZoom(UNZOOMED)), view.fits({x: 0, y: 0, width: 800, height: 401}, VIEW_SIZE, evenZoom(UNZOOMED))]).toEqual([true, false]);
    });
});
