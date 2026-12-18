import {errorText} from "../../model/errorText";
import {CLOSING_PROJECT, confirmLeavingUnsavedDocuments, NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import type {LeavingPrompt, UnsavedDocuments} from "../../model/projectClosing";
import type {EditorAppProject} from "./editorAppProject";

const STAY = false;

function unsavedDocumentsOf(project: EditorAppProject): UnsavedDocuments {
    const workspace = project.workspace, dataAssets = project.dataAssets, settings = project.projectSettings, blueprints = project.blueprints.editors();
    return {
        get dirty(): boolean {
            return workspace?.scenes.dirty === true || dataAssets?.dirty === true || settings?.dirty === true || blueprints?.anyDirty === true;
        },
        save: async () => {
            if (dataAssets?.dirty === true) await dataAssets.save();
            if (settings?.dirty === true) await settings.save();
            await blueprints?.saveAll();
            await workspace?.scenes.saveAll();
        },
    };
}

export function closeProjectProblemOf(project: EditorAppProject): string | undefined {
    return project.session === undefined ? NO_PROJECT_OPEN_REASON : undefined;
}

export function confirmLeavingEditorAppProject(project: EditorAppProject, leaving: LeavingPrompt): Promise<boolean> {
    return confirmLeavingUnsavedDocuments(project.prompts, unsavedDocumentsOf(project), leaving).catch(error => {
        project.notice("error", errorText(error));
        return STAY;
    });
}

export async function closeEditorAppProject(project: EditorAppProject): Promise<void> {
    if (closeProjectProblemOf(project) !== undefined) return;
    if (await confirmLeavingEditorAppProject(project, CLOSING_PROJECT)) project.close();
}
