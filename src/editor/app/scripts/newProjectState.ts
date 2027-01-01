import type {World} from "@jsengine/engine/core";
import {newProjectFolderPath, newProjectPreview} from "../../model/newProjectForm";
import type {NewProjectRequest} from "../../model/newProjectForm";
import type {ProjectStart} from "../../model/projectStart";
import {DEFAULT_NEW_PROJECT_TEMPLATE, NEW_PROJECT_TEMPLATE_DESCRIPTIONS, NEW_PROJECT_TEMPLATES} from "../../project/newProjectTemplates";
import {NO_TEXT, showDisabled, showEnabled, showText} from "./dialogTree";
import type {NewProjectModal} from "./newProjectModal";
import {selectedIn, textIn} from "./widgetValues";

export const KEPT_IN_BROWSER_TEXT = "The project is kept in this browser.";

export function creatingText(folder: string): string {
    return `Creating ${folder}…`;
}

export function templateDescriptionText(request: NewProjectRequest): string {
    return `Makes ${NEW_PROJECT_TEMPLATE_DESCRIPTIONS[request.template]}.`;
}

export function newProjectRequestIn(world: World, shown: NewProjectModal): NewProjectRequest {
    return {
        name: textIn(world, shown.name),
        parentFolder: textIn(world, shown.parentFolder),
        template: NEW_PROJECT_TEMPLATES[selectedIn(world, shown.template)] ?? DEFAULT_NEW_PROJECT_TEMPLATE,
    };
}

export function showNewProjectState(world: World, shown: NewProjectModal, start: ProjectStart): void {
    const request = newProjectRequestIn(world, shown);
    const opening = start.phase === "opening";
    showText(world, shown.description, templateDescriptionText(request));
    const makesFolder = start.library === undefined;
    showEnabled(world, shown.place, makesFolder);
    showText(world, shown.preview, makesFolder ? newProjectPreview(request) : KEPT_IN_BROWSER_TEXT);
    const busy = start.creating ? creatingText(makesFolder ? newProjectFolderPath(request) : request.name) : NO_TEXT;
    showText(world, shown.busy, busy);
    showEnabled(world, shown.busy, busy.length > 0);
    const problem = start.newProjectProblem ?? NO_TEXT;
    showText(world, shown.problem, problem);
    showEnabled(world, shown.problem, problem.length > 0);
    showDisabled(world, shown.browse, opening);
    showDisabled(world, shown.create, opening);
    showDisabled(world, shown.cancel, opening);
}
