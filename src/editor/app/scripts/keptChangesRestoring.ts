import {System} from "@jsengine/engine/core";
import {errorText} from "@jsengine/engine/debugging";
import {saveDataOf} from "@jsengine/engine/saveData";
import {ChangeKeeping} from "../../model/changeKeeping";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {KeptChangeRecords} from "../../model/keptChangeRecords";
import type {ChangedDocuments, KeptProjectSettings} from "../../model/keptChanges";
import {EditorAppProject} from "./editorAppProject";

function changedDocumentsOf(project: EditorAppProject, workspace: EditorWorkspace): ChangedDocuments {
    const settings = project.projectSettings ?? {changesToKeep: () => project.keptSettings};
    return {workspace, blueprints: project.blueprints.editors(), dataAssets: project.dataAssets, settings};
}

export class EditorAppKeptChangesSystem extends System {
    private _followed: EditorWorkspace | undefined;

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject), workspace = project.workspace;
        if (workspace === this._followed) return;
        this._followed = workspace;
        if (workspace !== undefined) void this.keepChangesOf(project, workspace);
    }

    private async keepChangesOf(project: EditorAppProject, workspace: EditorWorkspace): Promise<void> {
        await project.workspaceHost.whenSettled();
        if (workspace.readOnly) return;
        const records = await KeptChangeRecords.of(saveDataOf(this.world), project.keptChangesKey ?? workspace.scenes.projectKey());
        if (project.workspace !== workspace) return;
        const openSettings = (kept: KeptProjectSettings): void => {
            project.keptSettings = kept;
            project.dialogs.request("projectSettings");
        };
        const keeping = project.changeKeeping = new ChangeKeeping(records, {documents: () => changedDocumentsOf(project, workspace), openSettings});
        await keeping.bringBack().catch(error => project.notice("error", `The unsaved changes kept for this project could not be read: ${errorText(error)}`));
        if (project.changeKeeping === keeping) keeping.start();
    }
}
