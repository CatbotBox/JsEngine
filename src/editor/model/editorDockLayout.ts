import {closePanel, openDockPanels, parseDockLayout} from "../../engine/ui/dock/dockLayout";
import type {DockLayout, DockRules} from "../../engine/ui/dock/dockLayout";
import {DOCK_PANEL_KINDS, isClientViewId, isDockPanelId, isFirstDockPanelInstance, isInstancedDockPanelKind, nextDockPanelInstance} from "../project/dockPanelIds";
import type {DockPanelId} from "../project/dockPanelIds";

export const EDITOR_DOCK_RULES: DockRules<DockPanelId> = {remembersClosed: isFirstDockPanelInstance};

export function parseEditorDockLayout(text: string | null): DockLayout<DockPanelId> | undefined {
    return parseDockLayout(text, isDockPanelId, EDITOR_DOCK_RULES);
}

export function withoutClientViews(layout: DockLayout<DockPanelId>): DockLayout<DockPanelId> {
    return openDockPanels(layout).filter(isClientViewId).reduce((current, view) => closePanel(current, view, EDITOR_DOCK_RULES), layout);
}

export function closedDockPanels(layout: DockLayout<DockPanelId>): DockPanelId[] {
    const open = new Set(openDockPanels(layout));
    return DOCK_PANEL_KINDS.filter(panel => !open.has(panel));
}

export function addableDockPanels(layout: DockLayout<DockPanelId>): DockPanelId[] {
    const open = new Set(openDockPanels(layout));
    return DOCK_PANEL_KINDS.flatMap((kind): DockPanelId[] => {
        if (!open.has(kind)) return [kind];
        return isInstancedDockPanelKind(kind) ? [nextDockPanelInstance(kind, open)] : [];
    });
}

export function releasedDockPanels(layout: DockLayout<DockPanelId>, panels: Iterable<DockPanelId>): DockPanelId[] {
    const open = new Set(openDockPanels(layout));
    return [...panels].filter(panel => !isFirstDockPanelInstance(panel) && !open.has(panel));
}
