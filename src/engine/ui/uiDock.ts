import {DOCK_LAYOUT_VERSION, findDockStack} from "./dock/dockLayout";
import type {DockLayout, DockNode, DockStack} from "./dock/dockLayout";
import {NO_MAXIMIZED_STACK, UiDockState} from "./uiDockState";
import {UiDropTarget} from "./uiDropTarget";
import {UiLayout} from "./uiLayout";
import {UiNodeComponent} from "./uiNodeComponent";

export const UI_DOCK_PANEL_DRAG_KIND = "uiDockPanel";
export const EMPTY_DOCK_LAYOUT: DockLayout = {version: DOCK_LAYOUT_VERSION, root: undefined, closed: [], floating: []};

export class UiDock extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiDropTarget, UiDockState];

    public layout: DockLayout = EMPTY_DOCK_LAYOUT;
    public maximized = NO_MAXIMIZED_STACK;
}

export function maximizedDockStack(layout: DockLayout, maximized: string): DockStack | undefined {
    return maximized === NO_MAXIMIZED_STACK ? undefined : findDockStack(layout, maximized);
}

export function shownDockRoot(layout: DockLayout, maximized: string): DockNode | undefined {
    return maximizedDockStack(layout, maximized) ?? layout.root;
}
