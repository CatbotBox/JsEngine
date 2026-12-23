import {System} from "@jsengine/engine/core";
import {errorText} from "@jsengine/engine/debugging";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {restoreKeptChanges} from "../../model/keptChanges";
import type {ChangedDocuments, RestoringDocuments} from "../../model/keptChanges";
import {EditorAppProject} from "./editorAppProject";

export function changedDocumentsOf(project: EditorAppProject): ChangedDocuments | undefined {
    const {workspace, dataAssets, projectSettings: settings} = project;
    return workspace === undefined ? undefined : {workspace, blueprints: project.blueprints.editors(), dataAssets, settings};
}

export class EditorAppKeptChangesSystem extends System {
    private _followed: EditorWorkspace | undefined;

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject), workspace = project.workspace;
        if (workspace === this._followed) return;
        this._followed = workspace;
        if (workspace !== undefined) void this.restoreOnceOpened(project, workspace);
    }

    private async restoreOnceOpened(project: EditorAppProject, workspace: EditorWorkspace): Promise<void> {
        await project.workspaceHost.whenSettled();
        const documents = changedDocumentsOf(project);
        if (documents?.workspace !== workspace) return;
        const openSettings: RestoringDocuments["openSettings"] = kept => {
            project.keptSettings = kept;
            project.dialogs.request("projectSettings");
        };
        await restoreKeptChanges({...documents, openSettings}, project.storage).catch(error => project.notice("error", `The unsaved changes kept for this project could not be read: ${errorText(error)}`));
    }
}
