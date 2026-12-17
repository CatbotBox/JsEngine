import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {childEntitiesOf, parentEntityOf} from "@jsengine/engine/scene";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiRect, UiTreeIndex} from "@jsengine/engine/ui";
import {boundsOf} from "../../model/blueprints";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {EditorAppBlueprintCanvas, EditorAppBlueprintDetails, EditorAppBlueprintView} from "./blueprintComponents";
import {snapOriginToCells} from "./blueprintNodeBoxes";
import {EditorAppSceneView} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppPrefabBreadcrumb} from "./sceneTabsComponents";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

const CANVAS_COMPONENTS = {read: {rect: UiRect}};
const WITH_ENTITY = {includeEntity: true as const};
const FIRST_VIEW_MARGIN_UNITS = 2;
const EMPTY_GRAPH_CORNER = 0;
const NO_WIDTH = 0;

export class EditorAppBlueprintViewSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppBlueprintView]);
    private readonly _details = this.createEntityQuery([EditorAppBlueprintDetails]);
    private readonly _canvases = this.createEntityQuery([EditorAppBlueprintCanvas, UiRect]);
    private _sceneKey: number | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._views, EditorAppProject);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const blueprints = project.blueprints;
        blueprints.bind(project.workspace);
        blueprints.useLook(editorAppLookOf(this.world).blueprint);
        this.returnToSceneWhenItChanges(blueprints, project.workspace);
        const shown = blueprints.active !== undefined;
        for (const view of entitiesIncludingDisabled(this._views)) {
            showIf(this.world, view, shown);
            for (const sibling of this.sceneSiblingsOf(view)) showIf(this.world, sibling, !shown);
        }
        for (const details of entitiesIncludingDisabled(this._details)) showIf(this.world, details, shown);
        this.measure(blueprints);
        if (shown) this.placeView(blueprints);
    }

    private returnToSceneWhenItChanges(blueprints: EditorAppBlueprints, workspaceOrNone: EditorWorkspace | undefined): void {
        const key = workspaceOrNone?.scenes.activeTab.key;
        if (this._sceneKey !== undefined && key !== this._sceneKey && blueprints.shown) blueprints.showScene();
        this._sceneKey = key;
    }

    private sceneSiblingsOf(view: Entity): readonly Entity[] {
        const parent = parentEntityOf(this.world, view);
        if (parent === undefined) return [];
        const entityManager = this.entityManager;
        return childEntitiesOf(this.world, parent).filter(child => entityManager.hasComponent(child, EditorAppSceneView) || entityManager.hasComponent(child, EditorAppPrefabBreadcrumb));
    }

    private measure(blueprints: EditorAppBlueprints): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        let measured: Entity = NULL_ENTITY;
        this._canvases.stream(CANVAS_COMPONENTS, WITH_ENTITY).consume(({entity, rect}) => {
            const node = tree === undefined ? NOT_IN_TREE : tree.indexOf(entity);
            if (tree === undefined || node === NOT_IN_TREE || measured !== NULL_ENTITY) return;
            const scale = tree.rootScaleOf(node);
            const left = rect.x * scale, top = rect.y * scale;
            blueprints.placement.place(entity, {left, top, right: left + rect.width * scale, bottom: top + rect.height * scale}, scale);
            measured = entity;
        });
        if (measured === NULL_ENTITY) blueprints.placement.forget();
    }

    private placeView(blueprints: EditorAppBlueprints): void {
        const canvas = blueprints.canvas();
        if (canvas === undefined) return;
        const look = blueprints.look;
        if (!blueprints.placed.has(canvas)) {
            const layout = canvas.editor.layout;
            if (layout === undefined || !(blueprints.placement.size.width > NO_WIDTH)) return;
            const bounds = boundsOf(layout.nodes.map(node => node.rect));
            const scale = canvas.view.scale;
            canvas.view.setOrigin({x: (bounds?.x ?? EMPTY_GRAPH_CORNER) - FIRST_VIEW_MARGIN_UNITS / scale.x, y: (bounds?.y ?? EMPTY_GRAPH_CORNER) - FIRST_VIEW_MARGIN_UNITS / scale.y});
            blueprints.placed.add(canvas);
        }
        snapOriginToCells(canvas.view, look.placementStep);
    }
}
