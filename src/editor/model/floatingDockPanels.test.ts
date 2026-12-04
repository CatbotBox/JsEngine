import {describe, expect, test} from "../../engine/testing/harness";
import {dockLayoutOf, dockSplit, dockStack, floatPanel, isFloatingPanel} from "../../engine/ui/dock/dockLayout";
import type {DockLayout} from "../../engine/ui/dock/dockLayout";
import {floatingDockPanels, floatingPanelRecords, floatingPanelsText, floatingWindowOfPanel, parseFloatingPanels, raisedFloatingWindow, withFloatingPanels} from "./floatingDockPanels";
import type {DockSlot} from "./dockSlots";

type Panel = "scene" | "game" | "console";

const PANELS: readonly unknown[] = ["scene", "game", "console"];
const CONSOLE_BOUNDS = {x: 2, y: 3, width: 40, height: 12};
const GAME_BOUNDS = {x: 10, y: 5, width: 30, height: 10};
const GAME_SLOT: DockSlot = {kind: "split", stack: "stack-2", split: "split-1", axis: "row", index: 1, share: 0.5, siblings: ["stack-1"]};

function isPanel(value: unknown): value is Panel {
    return PANELS.includes(value);
}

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

    test("records keep each floating panel's bounds and dock slot in front-to-back order and read back from their text", () => {
        const layout = twoFloating();
        const records = floatingPanelRecords(layout, new Map([["game", GAME_SLOT]]));
        expect(records).toEqual([{panel: "console", bounds: CONSOLE_BOUNDS}, {panel: "game", bounds: GAME_BOUNDS, slot: GAME_SLOT}]);
        expect(parseFloatingPanels(floatingPanelsText(records), isPanel)).toEqual(records);
    });

    test("restoring floats each recorded panel at its bounds, in order", () => {
        const restored = withFloatingPanels(docked(), [{panel: "console", bounds: CONSOLE_BOUNDS}, {panel: "game", bounds: GAME_BOUNDS}]);
        expect(restored.floating.map(window => window.bounds)).toEqual([CONSOLE_BOUNDS, GAME_BOUNDS]);
        expect([isFloatingPanel(restored, "console"), isFloatingPanel(restored, "game"), isFloatingPanel(restored, "scene")]).toEqual([true, true, false]);
    });

    test("unreadable text, other versions, unknown panels, bad bounds and repeated panels are dropped; a bad slot drops only the slot", () => {
        expect([parseFloatingPanels(null, isPanel), parseFloatingPanels("{", isPanel), parseFloatingPanels("{\"version\":2,\"panels\":[]}", isPanel)]).toEqual([[], [], []]);
        const text = JSON.stringify({version: 1, panels: [
            {panel: "inspector", bounds: CONSOLE_BOUNDS},
            {panel: "game", bounds: {x: 0, y: 0, width: 0, height: 4}},
            {panel: "console", bounds: CONSOLE_BOUNDS, slot: {kind: "tab", stack: "stack-1", index: -1}},
            {panel: "console", bounds: GAME_BOUNDS},
        ]});
        expect(parseFloatingPanels(text, isPanel)).toEqual([{panel: "console", bounds: CONSOLE_BOUNDS}]);
    });
});
