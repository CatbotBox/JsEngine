import {EditorAppGameCameraNotice, EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

export class EditorAppGameCameraNoticeSystem extends EditorAppSystem {
    private readonly _notices = this.createEntityQuery([EditorAppGameCameraNotice]);

    protected onCreate(): void {
        this.requireAnyForUpdate([EditorAppGameView]);
    }

    onUpdate(): void {
        const workspace = this.world.resources.getOrCreate(EditorAppProject).workspace;
        const shown = workspace !== undefined && workspace.gameCameraMissing && !workspace.closed;
        for (const notice of entitiesIncludingDisabled(this._notices)) showIf(this.world, notice, shown);
    }
}
