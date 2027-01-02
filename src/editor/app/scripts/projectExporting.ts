import {errorText} from "@jsengine/engine/debugging";
import {NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import {agreedToCode, projectZipName} from "../../model/projectLibraryModel";
import type {EditorAppProject} from "./editorAppProject";
import type {ProjectExporting} from "./editorAppCommands";
import {closeEditorAppProject, editorAppHasUnsavedDocuments} from "./projectClosing";

export const NO_FILE_SAVING = "This window cannot save files; open the editor in a browser or as an app";
export const UNSAVED_NOT_EXPORTED = "The zip holds the files as they were last saved; your unsaved changes are not in it.";

async function exportZip(project: EditorAppProject): Promise<void> {
    const services = project.session?.services, files = project.hostFiles;
    if (services === undefined || files === undefined) return;
    try {
        await files.save(projectZipName(services.name), await services.exportZip());
        project.notice("info", `Exported ${services.name} as ${projectZipName(services.name)}`);
        if (editorAppHasUnsavedDocuments(project)) project.notice("warn", UNSAVED_NOT_EXPORTED);
    } catch (error) {
        project.notice("error", `Could not export ${services.name}: ${errorText(error)}`);
    }
}

async function runProjectCode(project: EditorAppProject): Promise<void> {
    const id = project.session?.services?.path;
    if (id === undefined || await agreedToCode(project.prompts) !== "run") return;
    const start = project.start;
    await start?.library?.allowCode(id);
    await closeEditorAppProject(project);
    await start?.open(id, project.opener);
}

async function openFolder(project: EditorAppProject): Promise<void> {
    const start = project.start, library = start?.library;
    if (start === undefined || library === undefined) return;
    const chosen = await library.openFolder();
    if (library.problem !== undefined) project.notice("error", library.problem);
    if (chosen === undefined || chosen.id === project.session?.services?.path) return;
    await closeEditorAppProject(project);
    await start.open(chosen.id, project.opener);
}

export function projectExportingOf(project: EditorAppProject): ProjectExporting {
    return {
        exportZip: () => void exportZip(project),
        exportZipProblem: () => project.session?.services === undefined ? NO_PROJECT_OPEN_REASON : project.hostFiles?.offered === true ? undefined : NO_FILE_SAVING,
        runProjectCode: () => void runProjectCode(project),
        openFolder: () => void openFolder(project),
        offersFolders: () => project.start?.library?.offersFolders === true,
        offersProjectCode: () => project.session?.withoutCode === true,
    };
}
