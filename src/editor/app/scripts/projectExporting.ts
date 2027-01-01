import {errorText} from "@jsengine/engine/debugging";
import {NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import {agreedToCode, projectZipName, websiteZipName} from "../../model/projectLibraryModel";
import {WEBSITE_BEING_MADE, WEBSITE_NEEDS_CODE, WEBSITE_ONLY_ON_WEBSITES, WEBSITE_SAVED_FILES_ONLY, websiteDoneText, websiteFailedText, websiteStepText} from "../../model/websiteExportTexts";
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

async function exportWebsite(project: EditorAppProject): Promise<void> {
    const services = project.session?.services, files = project.hostFiles;
    if (services?.exportWebsite === undefined || files === undefined) return;
    const {name} = services, hadUnsaved = editorAppHasUnsavedDocuments(project);
    try {
        const website = await services.exportWebsite(step => project.notice("info", websiteStepText(step, name)));
        if ("errors" in website) {
            project.notice("error", websiteFailedText(name, website.errors));
            return;
        }
        await files.save(websiteZipName(name), website.zip);
        for (const warning of [...website.warnings].reverse()) project.notice("warn", warning);
        if (hadUnsaved) project.notice("warn", WEBSITE_SAVED_FILES_ONLY);
        project.notice("info", websiteDoneText(name, websiteZipName(name)));
    } catch (error) {
        project.notice("error", websiteFailedText(name, [errorText(error)]));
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

export function projectExportingOf(project: EditorAppProject): ProjectExporting {
    let makingWebsite = false;
    const savingProblem = () => project.session?.services === undefined ? NO_PROJECT_OPEN_REASON : project.hostFiles?.offered === true ? undefined : NO_FILE_SAVING;
    const offersWebsite = () => project.session?.services?.exportWebsite !== undefined;
    return {
        exportZip: () => void exportZip(project),
        exportZipProblem: savingProblem,
        exportWebsite: () => {
            makingWebsite = true;
            void exportWebsite(project).finally(() => makingWebsite = false);
        },
        exportWebsiteProblem: () => savingProblem() ?? (offersWebsite() ? undefined : WEBSITE_ONLY_ON_WEBSITES) ?? (project.session?.withoutCode === true ? WEBSITE_NEEDS_CODE : makingWebsite ? WEBSITE_BEING_MADE : undefined),
        offersWebsite,
        runProjectCode: () => void runProjectCode(project),
        offersProjectCode: () => project.session?.withoutCode === true,
    };
}
