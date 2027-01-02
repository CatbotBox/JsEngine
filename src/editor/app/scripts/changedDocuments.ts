import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {ChangedDocuments} from "../../model/keptChanges";
import type {OpenDocuments} from "../../model/unsavedPathUses";
import type {EditorAppProject} from "./editorAppProject";
import {saveUnsavedDocuments} from "./projectClosing";

export function changedDocumentsOf(project: EditorAppProject, workspace: EditorWorkspace): ChangedDocuments {
    const settings = project.projectSettings ?? {changesToKeep: () => project.keptSettings};
    return {workspace, blueprints: project.blueprints.editors(), dataAssets: project.dataAssets, code: project.code.documents, settings};
}

export function unsavedFilesOf({blueprints, code, dataAssets, projectSettings}: EditorAppProject): string[] {
    const {manifest, inputMap} = projectSettings?.changesToKeep() ?? {};
    return [...blueprints.editors()?.unsavedPaths ?? [], ...code.documents?.unsavedPaths ?? [], ...dataAssets?.unsavedPaths ?? [], ...[manifest, inputMap].flatMap(file => file === undefined ? [] : [file.path])];
}

export function openDocumentsOf(project: EditorAppProject, workspace: EditorWorkspace): OpenDocuments {
    return {changed: () => changedDocumentsOf(project, workspace), saveAll: () => saveUnsavedDocuments(project)};
}
