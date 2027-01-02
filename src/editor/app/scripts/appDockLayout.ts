import {dockLayoutOf, dockSplit, dockStack} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {BLUEPRINT_PANEL, BOTTOM_PANELS, CODE_PANEL, DEFAULT_BOTTOM_PANEL} from "../../project/dockPanelIds";
import type {DockPanelId} from "../../project/dockPanelIds";

export const HIERARCHY_SHARE = 0.2;
export const INSPECTOR_SHARE = 0.22;
export const BOTTOM_SHARE = 0.3;

const SPLIT_VIEWS = 2;
const WHOLE = 1;

export function editorAppDockLayout(): DockLayout<DockPanelId> {
    const viewShare = (WHOLE - HIERARCHY_SHARE) / SPLIT_VIEWS;
    const views = dockSplit<DockPanelId>("split-3", "row", [
        dockStack("stack-4", ["hierarchy", "systems"]),
        dockStack<DockPanelId>("stack-5", ["scene", "ui", CODE_PANEL]),
        dockStack<DockPanelId>("stack-6", ["game", BLUEPRINT_PANEL]),
    ], [HIERARCHY_SHARE, viewShare, viewShare]);
    const left = dockSplit("split-2", "column", [views, dockStack("stack-7", BOTTOM_PANELS, DEFAULT_BOTTOM_PANEL)], [WHOLE - BOTTOM_SHARE, BOTTOM_SHARE]);
    return dockLayoutOf(dockSplit("split-1", "row", [left, dockStack("stack-8", ["inspector", "entitySystems"])], [WHOLE - INSPECTOR_SHARE, INSPECTOR_SHARE]));
}
