import {CLOSING_PROJECT, confirmLeavingUnsavedDocuments, NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import type {LeavingPrompt, UnsavedDocuments} from "../../model/projectClosing";
import type {EditorAppProject} from "./editorAppProject";
import {errorText} from "@jsengine/engine/debugging";

const STAY = false;

export function editorAppHasUnsavedDocuments(project: EditorAppProject): boolean {
    return project.workspace?.scenes.dirty === true || project.dataAssets?.dirty === true || project.projectSettings?.dirty === true || project.blueprints.editors()?.anyDirty === true || project.code.documents?.anyDirty === true;
}

export async function saveUnsavedDocuments(project: EditorAppProject): Promise<void> {
    const workspace = project.workspace, dataAssets = project.dataAssets, settings = project.projectSettings, blueprints = project.blueprints.editors();
    await dataAssets?.saveAll();
    if (settings?.dirty === true) await settings.save();
    await blueprints?.saveAll();
    await project.code.documents?.saveAll();
    await workspace?.scenes.saveAll();
}

function unsavedDocumentsOf(project: EditorAppProject): UnsavedDocuments {
    return {
        get dirty(): boolean {
            return editorAppHasUnsavedDocuments(project);
        },
        save: () => saveUnsavedDocuments(project),
    };
}

export function closeProjectProblemOf(project: EditorAppProject): string | undefined {
    return project.session === undefined ? NO_PROJECT_OPEN_REASON : undefined;
}

export async function confirmLeavingEditorAppProject(project: EditorAppProject, leaving: LeavingPrompt): Promise<boolean> {
    try {
        const confirmed = await confirmLeavingUnsavedDocuments(project.prompts, unsavedDocumentsOf(project), leaving);
        if (confirmed) await project.changeKeeping?.discard();
        return confirmed;
    } catch (error) {
        project.notice("error", errorText(error));
        return STAY;
    }
}

export async function closeEditorAppProject(project: EditorAppProject): Promise<void> {
    if (closeProjectProblemOf(project) !== undefined) return;
    if (await confirmLeavingEditorAppProject(project, CLOSING_PROJECT)) project.close();
}
