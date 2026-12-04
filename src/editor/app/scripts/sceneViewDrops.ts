import type {Entity, World} from "@jsengine/engine/core";
import type {PointerPosition} from "@jsengine/engine/input";
import {UiEvents} from "@jsengine/engine/ui";
import type {UiDropValidator} from "@jsengine/engine/ui";
import type {DragPayload} from "../../model/editorWorkspace";
import {isAssetKind} from "../../model/projectFiles";
import {sceneOverlayPointOf} from "../../model/sceneViewArea";
import {EditorAppSceneView} from "./components";
import type {EditorAppProject} from "./editorAppProject";

const ACCEPTED = true;

function isInstantiable(drag: DragPayload | undefined): drag is Extract<DragPayload, {readonly kind: "asset"}> {
    return drag?.kind === "asset" && isAssetKind(drag.fileKind);
}

export class EditorAppSceneDrops implements UiDropValidator {
    public constructor(private readonly _world: World, private readonly _project: () => EditorAppProject) {
    }

    public acceptsDrop(target: Entity): boolean {
        if (!this.isSceneView(target)) return ACCEPTED;
        return isInstantiable(this._project().workspace?.drag);
    }

    public deliver(pointer: PointerPosition): void {
        const project = this._project(), workspace = project.workspace;
        for (const drop of this._world.resources.tryGet(UiEvents)?.of("drop") ?? []) {
            const view = project.sceneViews.all.find(candidate => candidate.entity === drop.target);
            const drag = workspace?.drag;
            if (view === undefined || workspace === undefined || view.area === undefined || !isInstantiable(drag)) continue;
            workspace.drag = undefined;
            void view.controller.dropAsset(drag.path, sceneOverlayPointOf(view.area, pointer.x, pointer.y));
        }
    }

    private isSceneView(target: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(target) && entityManager.hasComponent(target, EditorAppSceneView);
    }
}
