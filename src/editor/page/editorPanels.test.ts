import {describe, expect, test} from "../../engine/testing/harness";
import {placeDock} from "../../engine/ui/dock/dockGeometry";
import {dockLayoutText, dockStacks, openDockPanels, stackOfPanel} from "../../engine/ui/dock/dockLayout";
import {SPLITTER_THICKNESS_PX} from "../model/dockScreenGeometry";
import {closedDockPanels, parseEditorDockLayout} from "../model/editorDockLayout";
import {
    BOTTOM_HEIGHT_PX,
    defaultDockLayout,
    DOCK_PANEL_HOMES,
    dockPanelMinimumOf,
    HIERARCHY_WIDTH_PX,
    INSPECTOR_WIDTH_PX,
    REFERENCE_DOCK_AREA,
} from "./editorPanels";
import {BOTTOM_PANELS, DEFAULT_BOTTOM_PANEL, DOCK_PANEL_KINDS} from "../project/dockPanelIds";

const TOLERANCE_PX = 1;

describe("the default dock layout", () => {
    test("Hierarchy with System Hierarchy behind it, Scene with UI behind it | Game with Blueprint behind it and Inspector with Entity Systems behind it sit above the bottom panels with Project in front", () => {
        const layout = defaultDockLayout(REFERENCE_DOCK_AREA);
        expect(openDockPanels(layout)).toEqual(["hierarchy", "systems", "scene", "ui", "game", "blueprint", ...BOTTOM_PANELS, "inspector", "entitySystems"]);
        expect(stackOfPanel(layout, "systems")?.active).toBe("hierarchy");
        expect(stackOfPanel(layout, "entitySystems")?.active).toBe("inspector");
        expect(stackOfPanel(layout, "blueprint")?.active).toBe("game");
        expect(closedDockPanels(layout)).toEqual([]);
        expect(stackOfPanel(layout, "console")?.active).toBe(DEFAULT_BOTTOM_PANEL);
        expect(dockStacks(layout.root).length).toBe(5);
        expect(parseEditorDockLayout(dockLayoutText(layout))).toEqual(layout);
    });

    test("the side panels and the bottom stack get today's pixel sizes in the area they were made for", () => {
        const area = {width: 1400, height: 800};
        const layout = defaultDockLayout(area);
        const placement = placeDock(layout.root, {left: 0, top: 0, width: area.width, height: area.height}, dockPanelMinimumOf, SPLITTER_THICKNESS_PX);
        const rectOf = (panel: "hierarchy" | "inspector" | "project" | "scene" | "game") => placement.stacks.get(stackOfPanel(layout, panel)!.id)!;
        expect(Math.abs(rectOf("hierarchy").width - HIERARCHY_WIDTH_PX)).toBeLessThan(TOLERANCE_PX + 0.5);
        expect(Math.abs(rectOf("inspector").width - INSPECTOR_WIDTH_PX)).toBeLessThan(TOLERANCE_PX + 0.5);
        expect(Math.abs(rectOf("project").height - BOTTOM_HEIGHT_PX)).toBeLessThan(TOLERANCE_PX + 0.5);
        expect(Math.abs(rectOf("scene").width - rectOf("game").width)).toBeLessThan(TOLERANCE_PX + 0.5);
        expect(rectOf("inspector").height).toBe(area.height);
    });

    test("an area that has not been laid out yet falls back to the reference area", () => {
        expect(defaultDockLayout({width: 0, height: 0})).toEqual(defaultDockLayout(REFERENCE_DOCK_AREA));
    });

    test("every panel has a home to reopen in", () => {
        for (const panel of DOCK_PANEL_KINDS) expect(DOCK_PANEL_HOMES[panel].length).toBeGreaterThan(0);
    });
});
