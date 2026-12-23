import {describe, expect, test} from "../../engine/testing/harness";
import {
    dockPanelInstanceId,
    dockPanelInstanceOf,
    dockPanelKindOf,
    isFirstDockPanelInstance,
    isSceneViewId,
    nextDockPanelInstance,
} from "./dockPanelIds";

describe("dock panel ids", () => {
    test("an instance id names its kind and number, and the first instance is the bare kind", () => {
        expect(dockPanelInstanceId("scene", 1)).toBe("scene");
        expect(dockPanelInstanceId("scene", 3)).toBe("scene:3");
        expect([dockPanelKindOf("scene:3"), dockPanelInstanceOf("scene:3")]).toEqual(["scene", 3]);
        expect([dockPanelKindOf("console"), dockPanelInstanceOf("console")]).toEqual(["console", 1]);
        expect([isFirstDockPanelInstance("scene"), isFirstDockPanelInstance("scene:2"), isFirstDockPanelInstance("game")]).toEqual([true, false, true]);
    });

    test("only Scene view ids are scene view ids", () => {
        expect(["scene", "scene:2"].every(isSceneViewId)).toBe(true);
        expect(["game", "inspector", "scene:1", "scene:x"].some(isSceneViewId)).toBe(false);
    });

    test("the next instance is the lowest number not taken, so closed numbers are reused", () => {
        expect(nextDockPanelInstance("scene", [])).toBe("scene");
        expect(nextDockPanelInstance("scene", ["scene", "game"])).toBe("scene:2");
        expect(nextDockPanelInstance("scene", ["scene", "scene:2", "scene:4"])).toBe("scene:3");
        expect(nextDockPanelInstance("scene", ["scene:2"])).toBe("scene");
    });
});
