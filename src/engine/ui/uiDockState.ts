import {Component, NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import type {DockDrop} from "./dock/dockGeometry";
import type {DockLayout} from "./dock/dockLayout";

export const NO_DRAGGED_PANEL = "";
export const NO_MAXIMIZED_STACK = "";

export class UiDockState extends Component {
    public built: DockLayout | undefined = undefined;
    public builtMaximized = NO_MAXIMIZED_STACK;
    public readonly nodes = new Map<string, Entity>();
    public readonly pages = new Map<string, Entity>();
    public preview: Entity = NULL_ENTITY;
    public dragged = NO_DRAGGED_PANEL;
    public excludedStack: string | undefined = undefined;
    public drop: DockDrop | undefined = undefined;
}

export function endDockDrag(state: UiDockState): void {
    state.dragged = NO_DRAGGED_PANEL;
    state.excludedStack = undefined;
    state.drop = undefined;
}
