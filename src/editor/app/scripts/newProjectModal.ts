import type {Component, Entity, World} from "@jsengine/engine/core";
import {UiDropdown, UiTextField} from "@jsengine/engine/ui";
import {CREATE_PROJECT_TEXT, DEFAULT_NEW_PROJECT_NAME, NEW_PROJECT_NAME_LABEL, NEW_PROJECT_PARENT_LABEL, NEW_PROJECT_TEMPLATE_LABEL, NEW_PROJECT_TITLE, PARENT_FOLDER_NOTE} from "../../model/newProjectForm";
import {DEFAULT_NEW_PROJECT_TEMPLATE, NEW_PROJECT_TEMPLATE_LABELS, NEW_PROJECT_TEMPLATES} from "../../project/newProjectTemplates";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, NO_TEXT, primaryButtonParts, rowLayout, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";
import {BROWSE_TEXT} from "./startScreenModal";
import {CANCEL_TEXT} from "./textPromptModal";

export interface NewProjectModal extends ShownDialog {
    readonly place: Entity;
    readonly name: Entity;
    readonly parentFolder: Entity;
    readonly browse: Entity;
    readonly template: Entity;
    readonly description: Entity;
    readonly preview: Entity;
    readonly busy: Entity;
    readonly problem: Entity;
    readonly cancel: Entity;
    readonly create: Entity;
}

const DIALOG_NAME = "newProject";
const LABEL_WIDTH = 12;
const CONTROL_WIDTH = 48;
const FIELD_WIDTHS = {label: LABEL_WIDTH, control: CONTROL_WIDTH};
export const NEW_PROJECT_TEXT_WIDTH = LABEL_WIDTH + CONTROL_WIDTH;
const SELECTS_ON_FOCUS = true;

function noteParts(tree: DialogTree, text: string): Component[] {
    return wrappedTextParts(text, NEW_PROJECT_TEXT_WIDTH, tree.look.note);
}

export function spawnNewProjectModal(world: World, parentFolder: string): NewProjectModal {
    const tree = new DialogTree(world, DIALOG_NAME, NEW_PROJECT_TITLE);
    const name = tree.field(tree.dialog, "name", NEW_PROJECT_NAME_LABEL, FIELD_WIDTHS, [Object.assign(new UiTextField(), {text: DEFAULT_NEW_PROJECT_NAME, selectOnFocus: SELECTS_ON_FOCUS})]);
    const place = tree.add(tree.dialog, "place", [columnLayout(DIALOG_ROW_GAP)]);
    const parent = tree.field(place, "parentFolder", NEW_PROJECT_PARENT_LABEL, FIELD_WIDTHS, [Object.assign(new UiTextField(), {text: parentFolder})]);
    tree.add(place, "parentNote", noteParts(tree, PARENT_FOLDER_NOTE));
    const browse = tree.add(place, "browse", buttonParts(BROWSE_TEXT));
    const templates = Object.assign(new UiDropdown(), {
        options: NEW_PROJECT_TEMPLATES.map(template => NEW_PROJECT_TEMPLATE_LABELS[template]),
        selected: NEW_PROJECT_TEMPLATES.indexOf(DEFAULT_NEW_PROJECT_TEMPLATE),
    });
    const template = tree.field(tree.dialog, "template", NEW_PROJECT_TEMPLATE_LABEL, FIELD_WIDTHS, [templates]);
    const description = tree.add(tree.dialog, "description", noteParts(tree, NO_TEXT));
    const preview = tree.add(tree.dialog, "preview", wrappedTextParts(NO_TEXT, NEW_PROJECT_TEXT_WIDTH));
    const busy = tree.add(tree.dialog, "busy", noteParts(tree, NO_TEXT));
    const problem = tree.add(tree.dialog, "problem", wrappedTextParts(NO_TEXT, NEW_PROJECT_TEXT_WIDTH, tree.look.problem));
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    const create = tree.add(buttons, "create", primaryButtonParts(CREATE_PROJECT_TEXT, tree.look));
    tree.finish();
    return {modal: tree.modal, firstFocus: name, place, name, parentFolder: parent, browse, template, description, preview, busy, problem, cancel, create};
}
