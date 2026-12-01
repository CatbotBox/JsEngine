import {dockLayoutOf, dockSplit, dockStack} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import type {DockPanelId, DockPanelKind} from "../../project/dockPanelIds";

export const BOTTOM_PANELS: readonly DockPanelKind[] = ["project", "console", "history", "settings", "assets", "network"];
export const DEFAULT_BOTTOM_PANEL: DockPanelKind = "project";

const HIERARCHY_SHARE = 0.2;
const INSPECTOR_SHARE = 0.22;
const BOTTOM_SHARE = 0.3;
const SPLIT_VIEWS = 2;
const WHOLE = 1;

export function editorAppDockLayout(): DockLayout<DockPanelId> {
    const viewShare = (WHOLE - HIERARCHY_SHARE) / SPLIT_VIEWS;
    const views = dockSplit<DockPanelId>("split-3", "row", [
        dockStack("stack-4", ["hierarchy"]),
        dockStack("stack-5", ["scene"]),
        dockStack("stack-6", ["game"]),
    ], [HIERARCHY_SHARE, viewShare, viewShare]);
    const left = dockSplit("split-2", "column", [views, dockStack("stack-7", BOTTOM_PANELS, DEFAULT_BOTTOM_PANEL)], [WHOLE - BOTTOM_SHARE, BOTTOM_SHARE]);
    return dockLayoutOf(dockSplit("split-1", "row", [left, dockStack("stack-8", ["inspector"])], [WHOLE - INSPECTOR_SHARE, INSPECTOR_SHARE]));
}
