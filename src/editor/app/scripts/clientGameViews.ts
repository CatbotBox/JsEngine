import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Component, Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {parentEntityOf} from "@jsengine/engine/scene";
import {Children, Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {activatePanel, closePanel, EMPTY_DOCK_LAYOUT, isDockPanelOpen, openPanel, POINTER_FOCUS, stackOfPanel, UiBox, UiDock, UiFocus, UiFocusable, UiFocusScope, UiInteractable, UiLayout, UiSize, UiWorldView} from "@jsengine/engine/ui";
import type {DockHome} from "@jsengine/engine/ui";
import {EDITOR_DOCK_RULES} from "../../model/editorDockLayout";
import type {ProjectClientView, ProjectClientViews} from "../../model/projectClientViews";
import {GAME_VIEW_ID} from "../../project/dockPanelIds";
import type {ClientViewId, DockPanelId} from "../../project/dockPanelIds";
import {EditorAppDockSystem} from "./appDock";
import {EditorAppDock, EditorAppGameView, EditorAppPanel} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {changeAppDockLayout} from "./editorAppUi";
import type {AppDockLayout} from "./editorAppUi";
import {EditorAppLookRole} from "./lookComponents";
import {shownInUi} from "./shownInUi";
import {destroyUiTrees} from "./uiTrees";

interface ClientPanel {
    readonly view: ProjectClientView;
    panelOrNone: Entity | undefined;
    viewEntityOrNone: Entity | undefined;
}

interface GamePanel {
    readonly entity: Entity;
    readonly panel: Readonly<EditorAppPanel>;
}

const CLIENT_VIEW_HOMES: readonly DockHome<DockPanelId>[] = [{withPanel: GAME_VIEW_ID}, {nextTo: "scene", edge: "right"}, {rootEdge: "right"}];
const NO_VIEWS: readonly ProjectClientView[] = [];
const PANEL_LOOK_ROLE = "panel";
const FILL = 1;
const INCLUDE_DISABLED = true;
const PANEL_COMPONENTS = {read: {panel: EditorAppPanel}};
const EVERY_PANEL = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const CENTRED = "center";

function filling(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL});
}

function panelParts(contents: Entity, view: ProjectClientView, game: Readonly<EditorAppPanel>): readonly Component[] {
    return [
        new Parent(contents),
        Object.assign(new UiLayout(), {direction: "column"}),
        filling(),
        Object.assign(new EditorAppPanel(), {panel: view.panel, title: view.title, minimumWidth: game.minimumWidth, minimumHeight: game.minimumHeight}),
        new UiBox(),
        Object.assign(new EditorAppLookRole(), {role: PANEL_LOOK_ROLE}),
    ];
}

function frameParts(panel: Entity): readonly Component[] {
    return [
        new Parent(panel),
        Object.assign(new UiLayout(), {direction: "column", justify: CENTRED, align: CENTRED}),
        filling(),
    ];
}

function viewParts(frame: Entity, view: ProjectClientView): readonly Component[] {
    return [
        new Parent(frame),
        filling(),
        Object.assign(new UiWorldView(), {source: view.frames}),
        Object.assign(new UiInteractable(), {click: false, wheel: true}),
        new UiFocusable(),
        new UiFocusScope(),
        Object.assign(new EditorAppGameView(), {client: view.client}),
    ];
}

export class EditorAppClientGameViewsSystem extends System {
    private readonly _docks = this.createEntityQuery([EditorAppDock, UiDock]);
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);
    private readonly _shown = new Map<ClientViewId, ClientPanel>();
    private _shownViews: readonly ProjectClientView[] = NO_VIEWS;
    private _shownLayout: AppDockLayout | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EditorAppDockSystem, RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
    }

    onUpdate(): void {
        const dock = this._docks.tryGetSingleton({dock: UiDock})?.dock;
        if (dock === undefined || dock.layout === EMPTY_DOCK_LAYOUT) return;
        const clientViews = this.world.resources.getOrCreate(EditorAppProject).session?.clientViews;
        const views = clientViews?.views ?? NO_VIEWS;
        if (views !== this._shownViews) this.show(dock, views);
        if (dock.layout !== this._shownLayout) this.releaseClosed(dock.layout as AppDockLayout);
        if (clientViews !== undefined) this.focusRequested(dock, clientViews);
    }

    private show(dock: UiDock, views: readonly ProjectClientView[]): void {
        this._shownViews = views;
        const removed = [...this._shown.values()].filter(shown => !views.includes(shown.view));
        const added = views.filter(view => this._shown.get(view.panel)?.view !== view);
        for (const shown of removed) {
            this.destroyPanel(shown);
            this._shown.delete(shown.view.panel);
        }
        changeAppDockLayout(dock, layout => {
            const shownBesideGame = stackOfPanel(layout, GAME_VIEW_ID)?.active;
            const closed = removed.reduce((current, shown) => closePanel(current, shown.view.panel, EDITOR_DOCK_RULES), layout);
            const gameBack = removed.some(shown => shown.view.panel === shownBesideGame) ? activatePanel(closed, GAME_VIEW_ID) : closed;
            return added.reduce((current, view) => openPanel(current, view.panel, CLIENT_VIEW_HOMES), gameBack);
        });
        const game = this.gamePanel();
        for (const view of added) this._shown.set(view.panel, game === undefined ? {view, panelOrNone: undefined, viewEntityOrNone: undefined} : this.createPanel(view, game));
    }

    private releaseClosed(layout: AppDockLayout): void {
        this._shownLayout = layout;
        for (const shown of this._shown.values()) {
            if (shown.panelOrNone !== undefined && !isDockPanelOpen(layout, shown.view.panel)) this.destroyPanel(shown);
        }
    }

    private focusRequested(dock: UiDock, clientViews: ProjectClientViews): void {
        const client = clientViews.focusRequest;
        const shown = client === undefined ? undefined : this.shownClient(client);
        if (client === undefined || shown === undefined) return;
        const entity = shown.viewEntityOrNone;
        if (entity === undefined) {
            clientViews.focusTaken(client);
            return;
        }
        if (!this.entityManager.exists(entity)) return;
        if (!shownInUi(this.world, entity)) {
            changeAppDockLayout(dock, layout => activatePanel(layout, shown.view.panel));
            return;
        }
        this.world.resources.getOrCreate(UiFocus).focus(entity, POINTER_FOCUS);
        clientViews.focusTaken(client);
    }

    private shownClient(client: number): ClientPanel | undefined {
        return [...this._shown.values()].find(shown => shown.view.client === client);
    }

    private gamePanel(): GamePanel | undefined {
        let found: GamePanel | undefined;
        this._panels.stream(PANEL_COMPONENTS, EVERY_PANEL).consume(({entity, panel}) => {
            if (found === undefined && panel.panel === GAME_VIEW_ID) found = {entity, panel};
        });
        return found;
    }

    private createPanel(view: ProjectClientView, game: GamePanel): ClientPanel {
        const contents = parentEntityOf(this.world, game.entity);
        if (contents === undefined) return {view, panelOrNone: undefined, viewEntityOrNone: undefined};
        const buffer = commandBufferOf(this.world);
        const panel = buffer.createEntity(`clientPanel.${view.panel}`, panelParts(contents, view, game.panel));
        const frame = buffer.createEntity(`clientViewFrame.${view.panel}`, frameParts(panel));
        const viewEntity = buffer.createEntity(`clientView.${view.panel}`, viewParts(frame, view));
        buffer.addComponents(panel, [new Children(frame)]);
        buffer.addComponents(frame, [new Children(viewEntity)]);
        return {view, panelOrNone: panel, viewEntityOrNone: viewEntity};
    }

    private destroyPanel(shown: ClientPanel): void {
        const panel = shown.panelOrNone;
        shown.panelOrNone = shown.viewEntityOrNone = undefined;
        if (panel !== undefined) destroyUiTrees(this.world, commandBufferOf(this.world), [panel]);
    }
}
