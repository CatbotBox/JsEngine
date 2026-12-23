import {dockStacks, findFloatingWindow} from "../../engine/ui/dock/dockLayout";
import type {DockFloatingWindow, DockLayout} from "../../engine/ui/dock/dockLayout";

export function floatingWindowPanel<Panel extends string>(window: DockFloatingWindow<Panel>): Panel | undefined {
    return dockStacks(window.root)[0]?.active;
}

export function floatingDockPanels<Panel extends string>(layout: DockLayout<Panel>): Set<Panel> {
    return new Set(layout.floating.flatMap(window => dockStacks(window.root).flatMap(stack => stack.panels)));
}

export function floatingWindowOfPanel<Panel extends string>(layout: DockLayout<Panel>, panel: Panel): DockFloatingWindow<Panel> | undefined {
    return layout.floating.find(window => floatingWindowPanel(window) === panel);
}

export function raisedFloatingWindow<Panel extends string>(layout: DockLayout<Panel>, id: string): DockLayout<Panel> {
    const window = findFloatingWindow(layout, id);
    if (window === undefined || layout.floating[layout.floating.length - 1] === window) return layout;
    return {...layout, floating: [...layout.floating.filter(other => other !== window), window]};
}
