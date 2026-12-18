import {describe, expect, test} from "../../engine/testing/harness";
import {
    closeFloatingWindow,
    closePanel,
    DOCK_LAYOUT_VERSION,
    dockLayoutOf,
    dockLayoutText,
    dockSplit,
    dockStack,
    dockStacks,
    floatPanel,
    isDockPanelOpen,
    movePanel,
} from "../../engine/ui/dock/dockLayout";
import type {DockBounds, DockLayout, DockNode} from "../../engine/ui/dock/dockLayout";
import {addableDockPanels, closedDockPanels, EDITOR_DOCK_RULES, parseEditorDockLayout, releasedDockPanels} from "../model/editorDockLayout";
import {dockPanelHomesOf, dockPanelTitleOf} from "./editorPanels";
import {clientViewId, dockPanelKindOf, FIRST_CLIENT, isClientViewId, isDockPanelId, isFirstDockPanelInstance} from "../project/dockPanelIds";
import type {DockPanelId} from "../project/dockPanelIds";

const FLOAT_BOUNDS: DockBounds = {x: 100, y: 120, width: 480, height: 320};

function sample(): DockLayout<DockPanelId> {
    return dockLayoutOf<DockPanelId>(dockSplit("split-1", "row", [
        dockSplit("split-2", "column", [
            dockSplit("split-3", "row", [dockStack("stack-4", ["hierarchy"]), dockStack("stack-5", ["scene"]), dockStack("stack-6", ["game"])], [0.2, 0.4, 0.4]),
            dockStack("stack-7", ["project", "console", "history"]),
        ], [0.75, 0.25]),
        dockStack("stack-8", ["inspector"]),
    ], [0.8, 0.2]));
}

function shape(node: DockNode | undefined): string {
    if (node === undefined) return "-";
    if (node.kind === "stack") return `[${node.panels.map(panel => panel === node.active ? `*${panel}` : panel).join(",")}]`;
    return `${node.axis}(${node.children.map(shape).join(" ")})`;
}

describe("the editor's panels in the dock", () => {
    test("every panel kind that is not open counts as closed", () => {
        expect(closedDockPanels(sample())).toEqual(["systems", "entitySystems", "ui", "blueprint", "settings", "assets", "network"]);
        expect(closedDockPanels(closePanel(sample(), "history", EDITOR_DOCK_RULES))).toEqual(["systems", "entitySystems", "ui", "blueprint", "history", "settings", "assets", "network"]);
    });

    test("an extra Scene view docks like any panel, and closing it forgets it while the first Scene view is remembered", () => {
        const added = movePanel(sample(), "scene:2", {stack: "stack-5", edge: "right"});
        expect(shape(added.root)).toBe("row(column(row([*hierarchy] [*scene] [*scene:2] [*game]) [*project,console,history]) [*inspector])");
        const closedExtra = closePanel(added, "scene:2", EDITOR_DOCK_RULES);
        expect([isDockPanelOpen(closedExtra, "scene:2"), closedExtra.closed]).toEqual([false, []]);
        const closedFirst = closePanel(added, "scene", EDITOR_DOCK_RULES);
        expect(closedFirst.closed).toEqual([{panel: "scene", stack: "stack-5", index: 0}]);
    });

    test("closing a floating window remembers only first instances", () => {
        const floated = floatPanel(movePanel(sample(), "scene:2", {stack: "stack-6", index: 1}), "scene:2", FLOAT_BOUNDS);
        const window = floated.floating[0];
        const withConsole = movePanel(floated, "console", {stack: dockStacks(window.root)[0].id, index: 1});
        const closed = closeFloatingWindow(withConsole, window.id, EDITOR_DOCK_RULES);
        expect(closed.closed.map(entry => entry.panel)).toEqual(["console"]);
        expect(isDockPanelOpen(closed, "scene:2")).toBe(false);
    });

    test("Add Tab offers every closed panel, and for Scene the first view when it is closed or else the next free instance", () => {
        expect(addableDockPanels(sample())).toEqual(["systems", "entitySystems", "scene:2", "ui", "blueprint", "settings", "assets", "network"]);
        const withSecond = movePanel(sample(), "scene:2", {stack: "stack-5", index: 1});
        expect(addableDockPanels(withSecond)).toEqual(["systems", "entitySystems", "scene:3", "ui", "blueprint", "settings", "assets", "network"]);
        expect(addableDockPanels(closePanel(withSecond, "scene", EDITOR_DOCK_RULES))).toEqual(["systems", "entitySystems", "scene", "ui", "blueprint", "settings", "assets", "network"]);
        expect(addableDockPanels(closePanel(closePanel(withSecond, "scene:2", EDITOR_DOCK_RULES), "scene", EDITOR_DOCK_RULES))).toEqual(["systems", "entitySystems", "scene", "ui", "blueprint", "settings", "assets", "network"]);
    });

    test("registered extra instances that left the layout are released; first instances never are", () => {
        const withSecond = movePanel(sample(), "scene:2", {stack: "stack-5", index: 1});
        expect(releasedDockPanels(withSecond, ["scene", "scene:2", "console"])).toEqual([]);
        expect(releasedDockPanels(closePanel(closePanel(withSecond, "scene:2", EDITOR_DOCK_RULES), "scene", EDITOR_DOCK_RULES), ["scene", "scene:2", "console"])).toEqual(["scene:2"]);
    });

    test("a version 3 layout keeps its instances through its text, a version 2 layout still reads, and bad instance ids are dropped", () => {
        const layout = floatPanel(movePanel(sample(), "scene:2", {stack: "stack-5", index: 1}), "scene:2", FLOAT_BOUNDS);
        expect(DOCK_LAYOUT_VERSION).toBe(3);
        expect(parseEditorDockLayout(dockLayoutText(layout))).toEqual(layout);
        const versionTwo = {version: 2, root: sample().root, closed: [], floating: []};
        expect(parseEditorDockLayout(JSON.stringify(versionTwo))).toEqual(sample());
        const stack = (panels: readonly string[]): unknown => ({kind: "stack", id: "stack-1", panels, active: panels[0]});
        const parsed = parseEditorDockLayout(JSON.stringify({version: DOCK_LAYOUT_VERSION, root: stack(["scene:1", "scene:2", "game:2", "scene"]), closed: [{panel: "scene:2", stack: "stack-1", index: 0}]}));
        expect(shape(parsed?.root)).toBe("[*scene:2,scene]");
        expect(parsed?.closed).toEqual([]);
    });

    test("unknown panels in a stored layout are dropped and count as closed", () => {
        const text = JSON.stringify({
            version: DOCK_LAYOUT_VERSION,
            root: {kind: "split", id: "split-1", axis: "row", sizes: [1, 2, 1], children: [
                {kind: "stack", id: "stack-2", panels: ["timeline", "scene", 7], active: "timeline"},
                {kind: "stack", id: "stack-3", panels: ["profiler"], active: "profiler"},
                {kind: "stack", id: "stack-4", panels: ["game", "scene"], active: "scene"},
            ]},
            closed: [],
        });
        const parsed = parseEditorDockLayout(text);
        expect(shape(parsed?.root)).toBe("row([*scene] [*game])");
        expect(parsed === undefined ? [] : closedDockPanels(parsed)).toEqual(["hierarchy", "systems", "inspector", "entitySystems", "ui", "blueprint", "project", "console", "history", "settings", "assets", "network"]);
    });

    test("client views dock beside the Game view, are never offered, remembered or kept once closed, and survive a stored layout", () => {
        const first = clientViewId(FIRST_CLIENT), second = clientViewId(FIRST_CLIENT + 1);
        expect([isClientViewId(first), isClientViewId("client:0"), isClientViewId("client"), isDockPanelId(second), isFirstDockPanelInstance(first)]).toEqual([true, false, false, true, false]);
        expect([dockPanelTitleOf(first), dockPanelTitleOf(second), dockPanelKindOf(second)]).toEqual(["Client 1", "Client 2", "game"]);
        expect(dockPanelHomesOf(first)[0]).toEqual({nextTo: "game", edge: "right"});
        expect(dockPanelHomesOf(second)[0]).toEqual({nextTo: first, edge: "bottom"});
        const withClients = movePanel(movePanel(sample(), first, {stack: "stack-6", edge: "right"}), second, {stack: "stack-6", index: 1});
        expect(addableDockPanels(withClients)).toEqual(["systems", "entitySystems", "scene:2", "ui", "blueprint", "settings", "assets", "network"]);
        expect(parseEditorDockLayout(dockLayoutText(withClients))).toEqual(withClients);
        const closed = closePanel(closePanel(withClients, first, EDITOR_DOCK_RULES), second, EDITOR_DOCK_RULES);
        expect(closed.closed).toEqual([]);
        expect(releasedDockPanels(closed, [first, second, "game"])).toEqual([first, second]);
    });
});
