import {DOCK_LAYOUT_VERSION} from "./dock/dockLayout";
import type {DockLayout} from "./dock/dockLayout";
import {UiDockState} from "./uiDockState";
import {UiDropTarget} from "./uiDropTarget";
import {UiLayout} from "./uiLayout";
import {UiNodeComponent} from "./uiNodeComponent";

export const UI_DOCK_PANEL_DRAG_KIND = "uiDockPanel";
export const EMPTY_DOCK_LAYOUT: DockLayout = {version: DOCK_LAYOUT_VERSION, root: undefined, closed: [], floating: []};

export class UiDock extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiDropTarget, UiDockState];

    public layout: DockLayout = EMPTY_DOCK_LAYOUT;
}
