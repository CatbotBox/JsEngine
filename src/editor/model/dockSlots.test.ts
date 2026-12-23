import {describe, expect, test} from "../../engine/testing/harness";
import {closePanel, dockLayoutOf, dockSplit, dockStack, dockWindowOfPanel, findDockStack, floatPanel, MAIN_DOCK_WINDOW, moveFloatingWindow, stackOfPanel} from "../../engine/ui/dock/dockLayout";
import type {DockHome, DockLayout, DockNode} from "../../engine/ui/dock/dockLayout";
import {dockedAtSlot, dockSlotOf, dockSlotsText, parseDockSlots} from "./dockSlots";
import type {DockSlot} from "./dockSlots";

type Panel = "hierarchy" | "systems" | "scene" | "game" | "project" | "console" | "history" | "inspector";

const FLOATED = {x: 4, y: 3, width: 40, height: 12};
const MOVED = {x: 20, y: 9, width: 30, height: 10};
const PANELS: readonly unknown[] = ["hierarchy", "systems", "scene", "game", "project", "console", "history", "inspector"];
const NO_HOMES: readonly DockHome<Panel>[] = [];
const BOTTOM_HOME: readonly DockHome<Panel>[] = [{rootEdge: "bottom"}];
const SIZE_PRECISION = 1e9;

function isPanel(value: unknown): value is Panel {
    return PANELS.includes(value);
}

function editorLayout(): DockLayout<Panel> {
    const views = dockSplit<Panel>("split-3", "row", [dockStack("stack-4", ["hierarchy", "systems"]), dockStack("stack-5", ["scene"]), dockStack("stack-6", ["game"])], [0.2, 0.4, 0.4]);
    const left = dockSplit<Panel>("split-2", "column", [views, dockStack("stack-7", ["project", "console", "history"])], [0.7, 0.3]);
    return dockLayoutOf(dockSplit("split-1", "row", [left, dockStack("stack-8", ["inspector"])], [0.78, 0.22]));
}

function roundedNode(node: DockNode<Panel>): DockNode<Panel> {
    if (node.kind === "stack") return node;
    return {...node, children: node.children.map(roundedNode), sizes: node.sizes.map(size => Math.round(size * SIZE_PRECISION) / SIZE_PRECISION)};
}

function rounded(layout: DockLayout<Panel>): DockLayout<Panel> {
    return {...layout, root: layout.root === undefined ? undefined : roundedNode(layout.root)};
}

function floatedAndMoved(layout: DockLayout<Panel>, panel: Panel): DockLayout<Panel> {
    const floated = floatPanel(layout, panel, FLOATED);
    return moveFloatingWindow(floated, floated.floating[0].id, MOVED);
}

describe("dock slots (where a floated tab goes back to on Dock Tab)", () => {
    test("a tab floated out of a stack with other tabs docks back at its index in that stack, after the floating window moved", () => {
        const layout = editorLayout();
        const slot = dockSlotOf(layout, "console");
        const docked = dockedAtSlot(floatedAndMoved(layout, "console"), "console", slot, NO_HOMES);
        expect(slot).toEqual({kind: "tab", stack: "stack-7", index: 1});
        expect([docked.floating, findDockStack(docked, "stack-7")]).toEqual([[], dockStack("stack-7", ["project", "console", "history"], "console")]);
    });

    test("a tab alone in its stack comes back as that stack, at its place and share in the split that kept its other children", () => {
        const layout = editorLayout();
        const docked = dockedAtSlot(floatedAndMoved(layout, "game"), "game", dockSlotOf(layout, "game"), NO_HOMES);
        expect(rounded(docked)).toEqual(layout);
    });

    test("when floating it collapsed its split, the stack comes back beside the sibling that took the split's place", () => {
        const layout = editorLayout();
        const floated = floatedAndMoved(layout, "inspector");
        expect(floated.root?.id).toBe("split-2");
        expect(rounded(dockedAtSlot(floated, "inspector", dockSlotOf(layout, "inspector"), NO_HOMES))).toEqual(layout);
    });

    test("the only stack of the dock comes back as its root", () => {
        const layout = dockLayoutOf<Panel>(dockStack("stack-1", ["scene"]));
        const floated = floatedAndMoved(layout, "scene");
        expect(floated.root).toBeUndefined();
        expect(dockedAtSlot(floated, "scene", dockSlotOf(layout, "scene"), NO_HOMES)).toEqual(layout);
    });

    test("a slot whose stack is gone falls back to the panel's homes, and no slot at all does too", () => {
        const layout = editorLayout();
        const slot = dockSlotOf(layout, "console");
        const emptied = closePanel(closePanel(floatedAndMoved(layout, "console"), "project"), "history");
        const docked = dockedAtSlot(emptied, "console", slot, BOTTOM_HOME);
        expect([dockWindowOfPanel(docked, "console"), stackOfPanel(docked, "console")?.panels, docked.floating]).toEqual([MAIN_DOCK_WINDOW, ["console"], []]);
        expect(dockWindowOfPanel(dockedAtSlot(floatedAndMoved(layout, "game"), "game", undefined, BOTTOM_HOME), "game")).toBe(MAIN_DOCK_WINDOW);
    });

    test("a docked panel has a slot; a floating one has none and docking a docked panel only activates it", () => {
        const layout = editorLayout();
        expect(dockSlotOf(floatedAndMoved(layout, "game"), "game")).toBeUndefined();
        const docked = dockedAtSlot(layout, "systems", dockSlotOf(layout, "systems"), NO_HOMES);
        expect([docked.root === layout.root, stackOfPanel(docked, "systems")?.panels, stackOfPanel(docked, "systems")?.active]).toEqual([false, ["hierarchy", "systems"], "systems"]);
    });

    test("slots of every kind read back from their text; unreadable text, unknown panels and bad slots are dropped", () => {
        const layout = editorLayout();
        const slots = new Map<Panel, DockSlot>([["console", dockSlotOf(layout, "console")!], ["game", dockSlotOf(layout, "game")!], ["scene", {kind: "root", stack: "stack-1"}]]);
        expect([...parseDockSlots(dockSlotsText(slots), isPanel)]).toEqual([...slots]);
        const damaged = JSON.stringify({console: {kind: "tab", stack: "stack-7", index: -1}, game: {...slots.get("game"), share: 1}, network: {kind: "root", stack: "stack-1"}, scene: slots.get("scene")});
        expect([...parseDockSlots(damaged, isPanel)]).toEqual([["scene", slots.get("scene")]]);
        expect([null, "{", "[]"].map(text => parseDockSlots(text, isPanel).size)).toEqual([0, 0, 0]);
    });
});
