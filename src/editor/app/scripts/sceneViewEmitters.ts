import {EditorAppEmitterButtons, EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

export class EditorAppEmitterButtonsSystem extends EditorAppSystem {
    private readonly _rows = this.createEntityQuery([EditorAppEmitterButtons]);

    protected onCreate(): void {
        this.requireAnyForUpdate([EditorAppSceneView]);
    }

    onUpdate(): void {
        const workspace = this.world.resources.getOrCreate(EditorAppProject).workspace, isPlaying = workspace !== undefined && workspace.emitterPreview.emitters > 0;
        for (const row of entitiesIncludingDisabled(this._rows)) showIf(this.world, row, isPlaying);
    }
}
