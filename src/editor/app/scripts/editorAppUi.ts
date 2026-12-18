import {ENTITIES_INCLUDING_DISABLED, EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import {parentEntityOf} from "@jsengine/engine/scene";
import type {Entity, World} from "@jsengine/engine/core";
import {closePanel, closeUiPicker, EMITS_CANCEL, findDockStack, isDockPanelOpen, isFloatingPanel, KEYBOARD_FOCUS, movePanel, openPanel, openUiPicker, stackOfPanel, UiDock, UiFocus, UiPicker, UiPickerState} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {EDITOR_DOCK_RULES} from "../../model/editorDockLayout";
import {NO_CLIENT} from "../../model/projectGameView";
import type {DockFloating} from "../../model/windowCommands";
import {newSceneViewHomes, nextSceneView} from "../../model/sceneViewDocking";
import type {DockPanelId, DockPanelKind} from "../../project/dockPanelIds";
import {editorAppDockLayout} from "./appDockLayout";
import {appPanelHomesOf} from "./appPanelHomes";
import {EditorAppDock, EditorAppGameView, EditorAppPanel} from "./components";
import {EditorAppDockFloating} from "./editorAppDockFloating";
import type {EditorAppSceneViews} from "./sceneViews";
import type {EditorAppDialogKind, EditorAppDialogs} from "./editorAppDialogs";
import {EditorAppCommandPalette} from "./menuComponents";
import type {CommandPaletteChoices} from "./paletteChoices";

export interface EditorAppUiHooks {
    readonly floating: DockFloating;

    showPanel(panel: DockPanelKind): void;

    newSceneView(): void;

    panelOpen(panel: DockPanelId): boolean;

    closePanel(panel: DockPanelId): void;

    panelMaximized(panel: DockPanelId): boolean;

    toggleMaximized(panel: DockPanelId): void;

    addPanelBeside(panel: DockPanelId, besidePanel: DockPanelId): void;

    resetLayout(): void;

    toggleCommandPalette(): void;

    openDialog(kind: EditorAppDialogKind): void;

    focusGameView(): void;

    focusSceneView(): void;

    panelFocused(panel: DockPanelKind): boolean;

    quitUnavailableReason(): string | undefined;

    quit(): void;
}

export const NO_MAXIMIZED_STACK = "";
export const NO_APP_TO_QUIT_REASON = "This editor world runs without an app to quit";

export type AppDockLayout = DockLayout<DockPanelId>;

export class EditorAppUi implements EditorAppUiHooks {
    public paletteReturnFocus: Entity = NULL_ENTITY;
    public readonly floating = new EditorAppDockFloating(change => this.changeLayout(change));
    private _world: World | undefined;
    private _docks: EntityQuery<[typeof EditorAppDock, typeof UiDock]> | undefined;
    private _palettes: EntityQuery<[typeof EditorAppCommandPalette, typeof UiPicker, typeof UiPickerState]> | undefined;
    private _gameViews: EntityQuery<[typeof EditorAppGameView]> | undefined;
    private _panels: EntityQuery<[typeof EditorAppPanel]> | undefined;
    private _quitAnswer: Promise<boolean> | undefined;

    public constructor(private readonly _paletteChoices: () => CommandPaletteChoices, private readonly _dialogs: EditorAppDialogs, private readonly _sceneViews: EditorAppSceneViews,
                       private readonly _confirmQuitting: () => Promise<boolean>) {
    }

    public bind(world: World): void {
        this._world = world;
        this.floating.bind(world);
        this._docks = new EntityQuery(world, [EditorAppDock, UiDock]);
        this._palettes = new EntityQuery(world, [EditorAppCommandPalette, UiPicker, UiPickerState]);
        this._gameViews = new EntityQuery(world, [EditorAppGameView]);
        this._panels = new EntityQuery(world, [EditorAppPanel]);
    }

    public showPanel(panel: DockPanelKind): void {
        this.changeLayout(layout => openPanel(layout, panel, appPanelHomesOf(panel)));
        this.unmaximizeUnless(panel);
        this.floating.raisePanel(panel);
    }

    public newSceneView(): void {
        const layout = this.dock()?.layout as AppDockLayout | undefined;
        const view = layout === undefined ? undefined : nextSceneView(layout);
        if (layout === undefined || view === undefined) return;
        const focused = this._sceneViews.focusedView;
        const homes = newSceneViewHomes(view, focused, isDockPanelOpen(layout, focused), appPanelHomesOf(view));
        this.changeLayout(current => openPanel(current, view, homes));
        this.unmaximizeUnless(view);
        this._sceneViews.requestFocus(view);
    }

    public panelOpen(panel: DockPanelId): boolean {
        const layout = this.dock()?.layout as AppDockLayout | undefined;
        return layout !== undefined && isDockPanelOpen(layout, panel);
    }

    public closePanel(panel: DockPanelId): void {
        this.changeLayout(layout => closePanel(layout, panel, EDITOR_DOCK_RULES));
    }

    public panelMaximized(panel: DockPanelId): boolean {
        const dock = this.dock();
        return dock !== undefined && dock.maximized !== NO_MAXIMIZED_STACK && stackOfPanel(dock.layout as AppDockLayout, panel)?.id === dock.maximized;
    }

    public toggleMaximized(panel: DockPanelId): void {
        const dock = this.dock();
        const stack = dock === undefined ? undefined : stackOfPanel(dock.layout as AppDockLayout, panel);
        if (dock === undefined || stack === undefined) return;
        dock.maximized = dock.maximized === stack.id ? NO_MAXIMIZED_STACK : stack.id;
    }

    public addPanelBeside(panel: DockPanelId, besidePanel: DockPanelId): void {
        this.changeLayout(layout => {
            const beside = stackOfPanel(layout, besidePanel);
            if (beside === undefined) return layout;
            return isFloatingPanel(layout, besidePanel) ? openPanel(layout, panel, appPanelHomesOf(panel)) : movePanel(layout, panel, {stack: beside.id, index: beside.panels.length});
        });
    }

    public resetLayout(): void {
        const dock = this.dock();
        if (dock === undefined) return;
        dock.layout = editorAppDockLayout();
        dock.maximized = NO_MAXIMIZED_STACK;
    }

    public maximizeStack(stackId: string): void {
        const dock = this.dock();
        if (dock !== undefined && (stackId === NO_MAXIMIZED_STACK || findDockStack(dock.layout, stackId) !== undefined)) dock.maximized = stackId;
    }

    public toggleCommandPalette(): void {
        const world = this._world;
        const palette = this._palettes?.tryGetSingleton({picker: UiPicker, state: UiPickerState}, {includeEntity: true});
        if (world === undefined || palette === undefined) return;
        if (palette.state.popup !== NULL_ENTITY) {
            closeUiPicker(world, palette.entity, EMITS_CANCEL);
            return;
        }
        palette.picker.items = this._paletteChoices().refresh();
        this.paletteReturnFocus = world.resources.getOrCreate(UiFocus).focused;
        openUiPicker(world, palette.entity);
    }

    public openDialog(kind: EditorAppDialogKind): void {
        this._dialogs.request(kind);
    }

    public focusGameView(): void {
        let main: Entity = NULL_ENTITY;
        this._gameViews?.stream({read: {view: EditorAppGameView}}, {includeEntity: true}).consume(({entity, view}) => {
            if (view.client === NO_CLIENT) main = entity;
        });
        if (this._world !== undefined && main !== NULL_ENTITY) this._world.resources.getOrCreate(UiFocus).focus(main, KEYBOARD_FOCUS);
    }

    public focusSceneView(): void {
        const view = this._sceneViews.focused;
        if (this._world === undefined || view === undefined) return;
        this.showPanel("scene");
        this._world.resources.getOrCreate(UiFocus).focus(view.entity, KEYBOARD_FOCUS);
    }

    public panelFocused(panel: DockPanelKind): boolean {
        const world = this._world;
        if (world === undefined) return false;
        let content: Entity = NULL_ENTITY;
        this._panels?.stream({read: {shown: EditorAppPanel}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, shown}) => {
            if (shown.panel === panel) content = entity;
        });
        for (let node: Entity | undefined = world.resources.tryGet(UiFocus)?.focused; node !== undefined && node !== NULL_ENTITY; node = parentEntityOf(world, node)) {
            if (node === content) return true;
        }
        return false;
    }

    public quitUnavailableReason(): string | undefined {
        return this._world?.app === undefined ? NO_APP_TO_QUIT_REASON : undefined;
    }

    public quit(): void {
        if (this.quitUnavailableReason() !== undefined || this._quitAnswer !== undefined) return;
        void this.askToQuit().then(confirmed => {
            if (confirmed) this._world?.requestQuit();
        });
    }

    public askToQuit(): Promise<boolean> {
        return this._quitAnswer ??= this._confirmQuitting().finally(() => this._quitAnswer = undefined);
    }

    public dock(): UiDock | undefined {
        return this._docks?.tryGetSingleton({dock: UiDock})?.dock;
    }

    private unmaximizeUnless(panel: DockPanelId): void {
        const dock = this.dock();
        if (dock !== undefined && dock.maximized !== NO_MAXIMIZED_STACK && stackOfPanel(dock.layout as AppDockLayout, panel)?.id !== dock.maximized) dock.maximized = NO_MAXIMIZED_STACK;
    }

    private changeLayout(change: (layout: AppDockLayout) => AppDockLayout): void {
        const dock = this.dock();
        if (dock !== undefined) changeAppDockLayout(dock, change);
    }
}

export function changeAppDockLayout(dock: UiDock, change: (layout: AppDockLayout) => AppDockLayout): void {
    const changed = change(dock.layout as AppDockLayout);
    if (changed !== dock.layout) dock.layout = changed;
    if (dock.maximized !== NO_MAXIMIZED_STACK && findDockStack(changed, dock.maximized) === undefined) dock.maximized = NO_MAXIMIZED_STACK;
}
