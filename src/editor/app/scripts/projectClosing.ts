import {errorText} from "../../model/errorText";
import {confirmClosingProject, NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import type {UnsavedDocuments} from "../../model/projectClosing";
import type {EditorAppProject} from "./editorAppProject";

const KEEP_OPEN = false;

function unsavedDocumentsOf(project: EditorAppProject): UnsavedDocuments {
    const workspace = project.workspace, dataAssets = project.dataAssets, blueprints = project.blueprints.editors();
    return {
        get dirty(): boolean {
            return workspace?.scenes.dirty === true || dataAssets?.dirty === true || blueprints?.anyDirty === true;
        },
        save: async () => {
            if (dataAssets?.dirty === true) await dataAssets.save();
            await blueprints?.saveAll();
            await workspace?.scenes.saveAll();
        },
    };
}

export function closeProjectProblemOf(project: EditorAppProject): string | undefined {
    return project.session === undefined ? NO_PROJECT_OPEN_REASON : undefined;
}

export async function closeEditorAppProject(project: EditorAppProject): Promise<void> {
    if (closeProjectProblemOf(project) !== undefined) return;
    const confirmed = await confirmClosingProject(project.prompts, unsavedDocumentsOf(project)).catch(error => {
        project.notice("error", errorText(error));
        return KEEP_OPEN;
    });
    if (confirmed) project.close();
}
