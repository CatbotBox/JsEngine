import {EntityQuery} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {floatPanel, hasOwnFloatingWindow, isFloatingPanel, moveFloatingWindow, stackOfPanel, UiDock} from "@jsengine/engine/ui";
import type {DockBounds, DockLayout} from "@jsengine/engine/ui";
import {dockedAtSlot, dockSlotOf} from "../../model/dockSlots";
import type {DockSlot} from "../../model/dockSlots";
import {floatingWindowOfPanel, raisedFloatingWindow} from "../../model/floatingDockPanels";
import {DEFAULT_FLOATING_PANEL_SIZE, floatedPanelBounds} from "../../model/floatingPanelBounds";
import type {DockFloating} from "../../model/windowCommands";
import type {DockPanelId} from "../../project/dockPanelIds";
import {appPanelHomesOf} from "./appPanelHomes";
import {EditorAppDock, EditorAppPanel} from "./components";
import {floatingPanelPlacement, panelContents, shownStackBounds} from "./floatingPanelPlacement";
import type {PanelQuery} from "./floatingPanelPlacement";

type AppDockLayout = DockLayout<DockPanelId>;

export type DockLayoutChange = (change: (layout: AppDockLayout) => AppDockLayout) => void;

const UNPLACED_BOUNDS: DockBounds = {x: 0, y: 0, ...DEFAULT_FLOATING_PANEL_SIZE};
const WITH_ENTITY = {includeEntity: true as const};

export class EditorAppDockFloating implements DockFloating {
    public readonly slots = new Map<DockPanelId, DockSlot>();
    private _world: World | undefined;
    private _docks: EntityQuery<[typeof EditorAppDock, typeof UiDock]> | undefined;
    private _panels: PanelQuery | undefined;

    public constructor(private readonly _changeLayout: DockLayoutChange) {
    }

    public bind(world: World): void {
        this._world = world;
        this._docks = new EntityQuery(world, [EditorAppDock, UiDock]);
        this._panels = new EntityQuery<(typeof EditorAppPanel)[]>(world, [EditorAppPanel]);
    }

    public panelFloating(panel: DockPanelId): boolean {
        const layout = this.layout();
        return layout !== undefined && isFloatingPanel(layout, panel);
    }

    public panelHasOwnWindow(panel: DockPanelId): boolean {
        const layout = this.layout();
        return layout !== undefined && hasOwnFloatingWindow(layout, panel);
    }

    public floatPanel(panel: DockPanelId): void {
        const layout = this.layout();
        if (layout === undefined) return;
        const bounds = this.floatedBounds(layout, panel), slot = dockSlotOf(layout, panel);
        this._changeLayout(current => floatPanel(current, panel, bounds));
        if (slot === undefined) this.slots.delete(panel);
        else this.slots.set(panel, slot);
    }

    public dockPanel(panel: DockPanelId): void {
        const slot = this.slots.get(panel);
        this._changeLayout(current => dockedAtSlot(current, panel, slot, appPanelHomesOf(panel)));
        this.slots.delete(panel);
    }

    public raisePanel(panel: DockPanelId): void {
        this._changeLayout(current => {
            const window = floatingWindowOfPanel(current, panel);
            return window === undefined ? current : raisedFloatingWindow(current, window.id);
        });
    }

    public placePanel(panel: DockPanelId, bounds: DockBounds): void {
        this._changeLayout(current => {
            const window = floatingWindowOfPanel(current, panel);
            return window === undefined ? current : moveFloatingWindow(current, window.id, bounds);
        });
    }

    private layout(): AppDockLayout | undefined {
        return this._docks?.tryGetSingleton({dock: UiDock})?.dock.layout as AppDockLayout | undefined;
    }

    private floatedBounds(layout: AppDockLayout, panel: DockPanelId): DockBounds {
        const world = this._world, dock = this._docks?.tryGetSingleton({dock: UiDock}, WITH_ENTITY)?.entity;
        if (world === undefined || dock === undefined || this._panels === undefined) return UNPLACED_BOUNDS;
        const placement = floatingPanelPlacement(world, dock, panelContents(this._panels).get(panel));
        if (placement === undefined) return UNPLACED_BOUNDS;
        const stack = stackOfPanel(layout, panel);
        return floatedPanelBounds(stack === undefined ? undefined : shownStackBounds(world, dock, stack.id), placement);
    }
}
