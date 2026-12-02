import {commandBufferOf, System} from "@jsengine/engine/core";
import type {Component, Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {parentEntityOf, parseSceneDocument, PrefabAsset, PrefabSpawner} from "@jsengine/engine/scene";
import {Children, Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiDock, UiLayout, UiSize} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {openExtraSceneViews} from "../../model/sceneViewDocking";
import {dockPanelTitle, FIRST_SCENE_VIEW} from "../../project/dockPanelIds";
import type {DockPanelId, SceneViewId} from "../../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import sceneViewPrefab from "../prefabs/sceneView.prefab.json";
import {EditorAppDockSystem} from "./appDock";
import {EditorAppDock, EditorAppPanel, EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSceneViewSystem} from "./sceneViewPanel";
import {destroyUiTrees} from "./uiTrees";

export const SCENE_VIEW_PREFAB_PATH = "prefabs/sceneView.prefab.json";

const INCLUDE_DISABLED = true;
const PANEL_COMPONENTS = {read: {panel: EditorAppPanel}};
const EVERY_PANEL = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const FILL = 1;

interface FirstScenePanel {
    readonly entity: Entity;
    readonly panel: Readonly<EditorAppPanel>;
}

function panelRootParts(contents: Entity, view: SceneViewId, first: Readonly<EditorAppPanel>): readonly Component[] {
    return [
        new Parent(contents),
        Object.assign(new UiLayout(), {direction: "column"}),
        Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL}),
        Object.assign(new EditorAppPanel(), {panel: view, title: dockPanelTitle(view, DOCK_PANEL_TITLES.scene), minimumWidth: first.minimumWidth, minimumHeight: first.minimumHeight}),
    ];
}

export class EditorAppSceneViewPanelsSystem extends System {
    private readonly _docks = this.createEntityQuery([EditorAppDock, UiDock]);
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);
    private readonly _extra = new Map<SceneViewId, Entity>();
    private _prefab: PrefabAsset | undefined;
    private _shownLayout: DockLayout | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppSceneViewSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EditorAppDockSystem, RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._docks);
    }

    onUpdate(): void {
        const layout = this._docks.tryGetSingleton({dock: UiDock})?.dock.layout as DockLayout<DockPanelId> | undefined;
        if (layout === undefined || layout === this._shownLayout) return;
        this._shownLayout = layout;
        const open = new Set(openExtraSceneViews(layout));
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const released = [...this._extra].filter(([view]) => !open.has(view));
        if (released.length > 0) destroyUiTrees(this.world, commandBufferOf(this.world), released.map(([, panel]) => panel));
        for (const [view] of released) {
            this._extra.delete(view);
            project.sceneViews.release(view, project.workspace);
            project.session?.sceneViews.close(view);
        }
        const first = this.firstScenePanel();
        for (const view of open) {
            if (!this._extra.has(view) && first !== undefined) this._extra.set(view, this.createPanel(view, first));
        }
    }

    private firstScenePanel(): FirstScenePanel | undefined {
        let found: FirstScenePanel | undefined;
        this._panels.stream(PANEL_COMPONENTS, EVERY_PANEL).consume(({entity, panel}) => {
            if (found === undefined && panel.panel === FIRST_SCENE_VIEW) found = {entity, panel};
        });
        return found;
    }

    private createPanel(view: SceneViewId, first: FirstScenePanel): Entity {
        const spawner = this.world.resources.tryGet(PrefabSpawner);
        const contents = parentEntityOf(this.world, first.entity);
        if (spawner === undefined || contents === undefined) throw new Error(`New Scene View needs a PrefabSpawner and the first Scene panel's parent to add ${view}`);
        const buffer = commandBufferOf(this.world);
        const panel = buffer.createEntity(`scenePanel.${view}`, panelRootParts(contents, view, first.panel));
        const spawned = spawner.spawn(buffer, this._prefab ??= new PrefabAsset(SCENE_VIEW_PREFAB_PATH, parseSceneDocument(sceneViewPrefab)));
        spawned.rootComponent(EditorAppSceneView).view = view;
        buffer.addComponents(spawned.root, [new Parent(panel)]);
        buffer.addComponents(panel, [new Children(spawned.root)]);
        return panel;
    }
}
