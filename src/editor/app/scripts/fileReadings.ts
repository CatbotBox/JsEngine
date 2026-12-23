import {AnimationClipNames} from "../../model/animationClipNames";
import {ClipSettingsFiles} from "../../model/clipSettingsFiles";
import {createCurveFiles} from "../../model/curveFiles";
import type {CurveFiles} from "../../model/curveFiles";
import type {EditorWorkspace} from "../../model/editorWorkspace";

export interface FileReadings {
    readonly clipNames: AnimationClipNames;
    readonly curves: CurveFiles;
    readonly clipSettings: ClipSettingsFiles;
}

export class WorkspaceFileReadings {
    private readings: FileReadings | undefined;
    private workspace: EditorWorkspace | undefined;

    public of(workspace: EditorWorkspace): FileReadings {
        if (this.readings !== undefined && this.workspace === workspace) return this.readings;
        this.dispose();
        this.workspace = workspace;
        const files = () => workspace.session.files;
        return this.readings = {clipNames: new AnimationClipNames(files), curves: createCurveFiles(files), clipSettings: new ClipSettingsFiles(files)};
    }

    public dispose(): void {
        this.readings?.clipNames.dispose();
        this.readings?.curves.dispose();
        this.readings?.clipSettings.dispose();
        this.readings = undefined;
        this.workspace = undefined;
    }
}
