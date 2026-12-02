import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {EditorStorage} from "../../model/editorStorage";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {ProjectViewArea} from "../../model/projectViewPointer";
import {SCREEN_UNIT_GIZMO_METRICS, sceneOverlayScaleOf} from "../../model/sceneViewArea";
import {forgetStoredSceneViewCamera} from "../../model/sceneViewCameras";
import {SceneViewController} from "../../model/sceneViewController";
import {FIRST_SCENE_VIEW} from "../../project/dockPanelIds";
import type {SceneViewId} from "../../project/dockPanelIds";

export interface EditorAppSceneView {
    readonly view: SceneViewId;
    readonly workspace: EditorWorkspace;
    readonly controller: SceneViewController;
    entity: Entity;
    area: ProjectViewArea | undefined;
    rootScale: number;
}

const UNSCALED = 1;
const UNROTATED = false;
const NO_FOCUS_REQUEST = undefined;

export class EditorAppSceneViews {
    public focusedView: SceneViewId = FIRST_SCENE_VIEW;
    public focusRequest: SceneViewId | undefined = NO_FOCUS_REQUEST;
    private readonly views = new Map<SceneViewId, EditorAppSceneView>();

    public constructor(private readonly storage: () => EditorStorage, private readonly nowMs: () => number) {
    }

    public get all(): readonly EditorAppSceneView[] {
        return [...this.views.values()];
    }

    public get focused(): EditorAppSceneView | undefined {
        return this.views.get(this.focusedView) ?? this.all[0];
    }

    public get capturesKeys(): boolean {
        return this.all.some(view => view.controller.capturesKeys);
    }

    public get selectionRotated(): boolean {
        return this.focused?.controller.selectionRotated ?? UNROTATED;
    }

    public of(view: SceneViewId): EditorAppSceneView | undefined {
        return this.views.get(view);
    }

    public bind(view: SceneViewId, entity: Entity, workspace: EditorWorkspace): EditorAppSceneView {
        const existing = this.views.get(view);
        if (existing !== undefined && existing.workspace === workspace) {
            existing.entity = entity;
            return existing;
        }
        existing?.controller.dispose();
        const bound: EditorAppSceneView = {view, workspace, entity, area: undefined, rootScale: UNSCALED, controller: new SceneViewController(workspace, {
            view,
            metrics: SCREEN_UNIT_GIZMO_METRICS,
            storage: this.storage(),
            nowMs: this.nowMs,
            overlayScale: () => bound.area === undefined ? undefined : sceneOverlayScaleOf(bound.area),
        })};
        this.views.set(view, bound);
        return bound;
    }

    public unbind(view: SceneViewId): void {
        this.views.get(view)?.controller.dispose();
        this.views.delete(view);
    }

    public release(view: SceneViewId, workspaceOrNone: EditorWorkspace | undefined): void {
        this.unbind(view);
        if (this.focusRequest === view) this.focusRequest = NO_FOCUS_REQUEST;
        if (this.focusedView === view) this.focusedView = FIRST_SCENE_VIEW;
        if (workspaceOrNone !== undefined) forgetStoredSceneViewCamera(this.storage(), workspaceOrNone.scenes.projectKey(), view);
    }

    public requestFocus(view: SceneViewId): void {
        this.focusedView = view;
        this.focusRequest = view;
    }

    public takeFocusRequest(view: SceneViewId): boolean {
        if (this.focusRequest !== view) return false;
        this.focusRequest = NO_FOCUS_REQUEST;
        return true;
    }

    public resendCameras(): void {
        for (const view of this.views.values()) view.controller.resendCamera();
    }

    public focusSelection(): Promise<void> {
        return this.focused?.controller.focusSelection() ?? Promise.resolve();
    }

    public entityOf(view: SceneViewId): Entity {
        return this.views.get(view)?.entity ?? NULL_ENTITY;
    }

    public dispose(): void {
        for (const view of this.views.values()) view.controller.dispose();
        this.views.clear();
    }
}
