import {describe, expect, test} from "../../engine/testing/harness";
import {dockLayoutOf, dockSplit, dockStack} from "../../engine/ui/dock/dockLayout";
import type {DockLayout} from "../../engine/ui/dock/dockLayout";
import type {DockPanelId} from "../project/dockPanelIds";
import {newSceneViewHomes, nextSceneView, openExtraSceneViews} from "./sceneViewDocking";

const HOMES = [{rootEdge: "top" as const}];
const FOCUSED_OPEN = true;
const FOCUSED_CLOSED = false;

function layoutWith(panels: readonly DockPanelId[]): DockLayout<DockPanelId> {
    return dockLayoutOf(dockSplit<DockPanelId>("split", "row", [dockStack("left", ["hierarchy"]), dockStack("views", panels)], [1, 1]));
}

describe("scene view docking", () => {
    test("the next Scene view takes the first free instance, the first one when it is closed", () => {
        expect(nextSceneView(layoutWith(["scene", "game"]))).toBe("scene:2");
        expect(nextSceneView(layoutWith(["scene", "scene:2", "game"]))).toBe("scene:3");
        expect(nextSceneView(layoutWith(["game"]))).toBe("scene");
    });

    test("a new Scene view opens as a tab beside the focused one while that is open, else at its own homes", () => {
        expect(newSceneViewHomes("scene:2", "scene", FOCUSED_OPEN, HOMES)).toEqual([{withPanel: "scene"}, ...HOMES]);
        expect(newSceneViewHomes("scene:2", "scene", FOCUSED_CLOSED, HOMES)).toEqual(HOMES);
        expect(newSceneViewHomes("scene", "scene", FOCUSED_OPEN, HOMES)).toEqual(HOMES);
    });

    test("lists the open Scene views beyond the first", () => {
        expect(openExtraSceneViews(layoutWith(["scene", "scene:2", "game", "scene:3"]))).toEqual(["scene:2", "scene:3"]);
        expect(openExtraSceneViews(layoutWith(["scene"]))).toEqual([]);
    });
});
