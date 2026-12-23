import {describe, expect, test} from "../../engine/testing/harness";
import {dockLayoutOf, dockSplit, dockStack, floatPanel} from "../../engine/ui/dock/dockLayout";
import type {DockLayout} from "../../engine/ui/dock/dockLayout";
import {floatingDockPanels, floatingWindowOfPanel, raisedFloatingWindow} from "./floatingDockPanels";

type Panel = "scene" | "game" | "console";

const CONSOLE_BOUNDS = {x: 2, y: 3, width: 40, height: 12};
const GAME_BOUNDS = {x: 10, y: 5, width: 30, height: 10};

function docked(): DockLayout<Panel> {
    return dockLayoutOf(dockSplit<Panel>("split-1", "row", [dockStack("stack-1", ["scene", "console"]), dockStack("stack-2", ["game"])], [0.5, 0.5]));
}

function twoFloating(): DockLayout<Panel> {
    return floatPanel(floatPanel(docked(), "console", CONSOLE_BOUNDS), "game", GAME_BOUNDS);
}

describe("floating dock panels (one panel per floating window, back to front)", () => {
    test("raising a floating window moves it to the front; raising the front one keeps the layout", () => {
        const layout = twoFloating();
        const consoleWindow = floatingWindowOfPanel(layout, "console")!;
        const raised = raisedFloatingWindow(layout, consoleWindow.id);
        expect(raised.floating.map(window => window.id)).toEqual([floatingWindowOfPanel(layout, "game")!.id, consoleWindow.id]);
        expect(raisedFloatingWindow(raised, consoleWindow.id)).toBe(raised);
        expect([...floatingDockPanels(raised)].sort()).toEqual(["console", "game"]);
    });
});
