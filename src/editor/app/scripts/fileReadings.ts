import {AnimationClipNames} from "../../model/animationClipNames";
import {CurveFiles} from "../../model/curveFiles";
import type {EditorWorkspace} from "../../model/editorWorkspace";

export interface FileReadings {
    readonly clipNames: AnimationClipNames;
    readonly curves: CurveFiles;
}

export class WorkspaceFileReadings {
    private readings: FileReadings | undefined;
    private workspace: EditorWorkspace | undefined;

    public of(workspace: EditorWorkspace): FileReadings {
        if (this.readings !== undefined && this.workspace === workspace) return this.readings;
        this.dispose();
        this.workspace = workspace;
        const files = () => workspace.session.files;
        return this.readings = {clipNames: new AnimationClipNames(files), curves: new CurveFiles(files)};
    }

    public dispose(): void {
        this.readings?.clipNames.dispose();
        this.readings?.curves.dispose();
        this.readings = undefined;
        this.workspace = undefined;
    }
}
