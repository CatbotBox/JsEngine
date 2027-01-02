import {System} from "@jsengine/engine/core";
import {errorText} from "@jsengine/engine/debugging";
import {saveDataOf} from "@jsengine/engine/saveData";
import {ChangeKeeping} from "../../model/changeKeeping";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {KeptChangeRecords} from "../../model/keptChangeRecords";
import type {KeptProjectSettings} from "../../model/keptChanges";
import {changedDocumentsOf, unsavedFilesOf} from "./changedDocuments";
import {EditorAppProject} from "./editorAppProject";


export class EditorAppKeptChangesSystem extends System {
    private _followed: EditorWorkspace | undefined;

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject), workspace = project.workspace;
        workspace?.setUnsavedFiles(unsavedFilesOf(project));
        if (workspace === this._followed) return;
        this._followed = workspace;
        if (workspace !== undefined) void this.keepChangesOf(project, workspace);
    }

    private async keepChangesOf(project: EditorAppProject, workspace: EditorWorkspace): Promise<void> {
        await project.workspaceHost.whenSettled();
        if (workspace.readOnly) return;
        const records = await KeptChangeRecords.of(saveDataOf(this.world), workspace.session.project.storageKey ?? project.keptChangesKey ?? workspace.scenes.projectKey());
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
