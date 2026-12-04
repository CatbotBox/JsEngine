import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {KEYBOARD_FOCUS, NOT_IN_TREE, UiFocus, UiRect, UiTreeIndex, UiWorldView} from "@jsengine/engine/ui";
import {isSceneViewId} from "../../project/dockPanelIds";
import type {SceneViewId} from "../../project/dockPanelIds";
import {EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {FloatingPanelCover} from "./floatingPanelCover";
import {gameViewArea} from "./gameViewArea";
import {rescaledWorldView, worldViewPixelScaleFor} from "./uiDensity";

const VIEW_COMPONENTS = {read: {marker: EditorAppSceneView, rect: UiRect}, write: {view: UiWorldView}};
const WITH_ENTITY = {includeEntity: true as const};
const UNSCALED = 1;

export class EditorAppSceneViewSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppSceneView, UiWorldView, UiRect]);
    private readonly _seen = new Set<SceneViewId>();
    private _cover!: FloatingPanelCover;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._views, EditorAppProject);
        this._cover = new FloatingPanelCover(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const session = project.session, workspace = project.workspace, tree = resources.tryGet(UiTreeIndex), registry = project.sceneViews;
        const pixelScale = worldViewPixelScaleFor(this.world);
        this._seen.clear();
        this._views.stream(VIEW_COMPONENTS, WITH_ENTITY).consume(({entity, marker, rect, view}) => {
            const id = marker.view;
            if (!isSceneViewId(id)) return Unchanged;
            this._seen.add(id);
            const frames = session?.sceneViews.open(id);
            if (workspace === undefined) {
                registry.unbind(id);
            } else {
                const bound = registry.bind(id, entity, workspace);
                const node = tree === undefined ? NOT_IN_TREE : tree.indexOf(entity);
                bound.rootScale = tree === undefined || node === NOT_IN_TREE ? UNSCALED : tree.rootScaleOf(node);
                bound.area = frames === undefined || node === NOT_IN_TREE ? undefined : gameViewArea(rect, bound.rootScale, frames, this._cover.unitBoxesOver(entity));
                if (registry.takeFocusRequest(id)) resources.getOrCreate(UiFocus).focus(entity, KEYBOARD_FOCUS);
            }
            const scaled = rescaledWorldView(view, pixelScale);
            if (view.source === frames) return scaled ? undefined : Unchanged;
            view.source = frames;
            return undefined;
        });
        for (const bound of registry.all) {
            if (this._seen.has(bound.view)) continue;
            registry.unbind(bound.view);
            session?.sceneViews.close(bound.view);
        }
        const elapsedSeconds = this.world.time.frameDeltaTimeMs / MS_PER_SECOND;
        for (const bound of registry.all) {
            if (bound.area !== undefined) bound.controller.tick(elapsedSeconds);
        }
    }
}
