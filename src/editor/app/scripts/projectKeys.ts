import type {Entity, World} from "@jsengine/engine/core";
import type {KeyDownEvent} from "@jsengine/engine/input";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {projectKeyAction} from "../../model/projectKeys";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectItems} from "./projectComponents";

const CONSUMED = true;
const NOT_CONSUMED = false;

export class EditorAppProjectKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const entityManager = this._world.entityManager;
        if (!entityManager.exists(focused) || !entityManager.hasComponent(focused, EditorAppProjectItems)) return NOT_CONSUMED;
        const project = this._world.resources.getOrCreate(EditorAppProject);
        const panel = project.projectPanel;
        if (panel === undefined) return NOT_CONSUMED;
        const assets = project.commands.assets;
        const primary = panel.primaryPath;
        switch (projectKeyAction(event.key, event.ctrl || event.meta)) {
            case "remove":
                assets.remove.runWith(panel.selectedPaths);
                return CONSUMED;
            case "duplicate":
                assets.duplicate.runWith(panel.selectedPaths);
                return CONSUMED;
            case "rename":
                if (primary === undefined) return NOT_CONSUMED;
                if (!assets.rename.runWith(primary)) project.commands.refusedRename.begin(assets.rename.stateOf(primary), project.workspace, this._world.platform.now());
                return CONSUMED;
            default:
                return NOT_CONSUMED;
        }
    }
}
