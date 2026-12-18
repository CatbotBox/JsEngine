import {closePanel, dockLayoutOf, dockSplit, dockStack, isDockPanelOpen, openPanel} from "@jsengine/engine/ui";
import type {DockHome, DockLayout, DockNode} from "@jsengine/engine/ui";

export const ROWS_PANEL = "rows";
export const CONSOLE_PANEL = "console";
export const HIERARCHY_PANEL = "hierarchy";
export const INSPECTOR_PANEL = "inspector";
export const FIELDS_PANEL = "fields";
export const GRID_PANEL = "grid";
export const LINES_PANEL = "lines";
export const TEXT_AREA_PANEL = "textArea";
export const BLUEPRINTS_PANEL = "blueprints";
export const GALLERY_PANELS: readonly string[] = [HIERARCHY_PANEL, ROWS_PANEL, INSPECTOR_PANEL, CONSOLE_PANEL];

const ROWS_SHARE = 0.3;
const HIERARCHY_SHARE = 0.32;
const INSPECTOR_SHARE = 0.38;
const STATUS_PREFIX = "dock: ";
const NO_DOCK = "empty";
const PANEL_SEPARATOR = ",";
const ACTIVE_MARKER = "*";
const CHILD_SEPARATOR = " ";
const NO_HOMES: readonly DockHome[] = [];

const PANEL_HOMES: ReadonlyMap<string, readonly DockHome[]> = new Map<string, readonly DockHome[]>([
    [ROWS_PANEL, [{withPanel: CONSOLE_PANEL}, {rootEdge: "left"}]],
    [CONSOLE_PANEL, [{withPanel: ROWS_PANEL}, {nextTo: HIERARCHY_PANEL, edge: "bottom"}, {rootEdge: "bottom"}]],
    [HIERARCHY_PANEL, [{nextTo: INSPECTOR_PANEL, edge: "left"}, {rootEdge: "left"}]],
    [INSPECTOR_PANEL, [{rootEdge: "right", share: INSPECTOR_SHARE}]],
    [FIELDS_PANEL, [{withPanel: INSPECTOR_PANEL}, {rootEdge: "right", share: INSPECTOR_SHARE}]],
    [GRID_PANEL, [{withPanel: ROWS_PANEL}, {rootEdge: "left"}]],
    [LINES_PANEL, [{withPanel: ROWS_PANEL}, {rootEdge: "left"}]],
    [TEXT_AREA_PANEL, [{withPanel: INSPECTOR_PANEL}, {rootEdge: "right", share: INSPECTOR_SHARE}]],
    [BLUEPRINTS_PANEL, [{withPanel: INSPECTOR_PANEL}, {rootEdge: "right", share: INSPECTOR_SHARE}]],
]);

export function galleryDockLayout(): DockLayout {
    return dockLayoutOf(dockSplit("split-1", "row", [
        dockStack("stack-2", [ROWS_PANEL, CONSOLE_PANEL]),
        dockStack("stack-3", [HIERARCHY_PANEL]),
        dockStack("stack-4", [INSPECTOR_PANEL]),
    ], [ROWS_SHARE, HIERARCHY_SHARE, INSPECTOR_SHARE]));
}

export function toggledGalleryPanel(layout: DockLayout, panel: string): DockLayout {
    return isDockPanelOpen(layout, panel) ? closePanel(layout, panel) : openPanel(layout, panel, PANEL_HOMES.get(panel) ?? NO_HOMES);
}

export function galleryDockShape(node: DockNode | undefined): string {
    if (node === undefined) return NO_DOCK;
    if (node.kind === "stack") return `[${node.panels.map(panel => panel === node.active ? ACTIVE_MARKER + panel : panel).join(PANEL_SEPARATOR)}]`;
    return `${node.axis}(${node.children.map(galleryDockShape).join(CHILD_SEPARATOR)})`;
}

export function galleryDockStatus(layout: DockLayout): string {
    return STATUS_PREFIX + galleryDockShape(layout.root);
}
