import type {Entity, World} from "@jsengine/engine/core";
import {UiDropdown, UiTextField} from "@jsengine/engine/ui";
import type {SavePathOptions} from "../../model/editorPrompts";
import {savePathFolderIndex, savePathFolderLabels} from "../../model/savePathAnswers";
import {buttonParts, DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, fixedWidth, labeledRow, NO_TEXT, PROBLEM_COLOR, rowLayout, textOf} from "./dialogTree";
import {CANCEL_TEXT} from "./textPromptModal";

export interface SavePathPromptModal {
    readonly modal: Entity;
    readonly folder: Entity;
    readonly name: Entity;
    readonly problem: Entity;
    readonly confirm: Entity;
    readonly cancel: Entity;
}

export const FOLDER_LABEL = "Folder";
export const NAME_LABEL = "Name";

const PROMPT_NAME = "savePathPrompt";
const LABEL_WIDTH = 8;
const FIELD_WIDTH = 40;
const SELECTS_ON_FOCUS = true;

export function spawnSavePathPromptModal(world: World, options: SavePathOptions): SavePathPromptModal {
    const tree = new DialogTree(world, PROMPT_NAME, options.title);
    const folderChoices = Object.assign(new UiDropdown(), {options: savePathFolderLabels(options), selected: savePathFolderIndex(options)});
    const folder = labeledRow(tree, tree.dialog, "folder", FOLDER_LABEL, LABEL_WIDTH, [folderChoices, fixedWidth(FIELD_WIDTH)]);
    const nameRow = tree.add(tree.dialog, "nameRow", [rowLayout(DIALOG_ROW_GAP)]);
    tree.add(nameRow, "nameLabel", [textOf(NAME_LABEL), fixedWidth(LABEL_WIDTH)]);
    const name = tree.add(nameRow, "name", [Object.assign(new UiTextField(), {text: options.name, selectOnFocus: SELECTS_ON_FOCUS}), fixedWidth(FIELD_WIDTH)]);
    tree.add(nameRow, "extension", [textOf(options.extension)]);
    const problem = tree.add(tree.dialog, "problem", [textOf(NO_TEXT, PROBLEM_COLOR)]);
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    const confirm = tree.add(buttons, "confirm", buttonParts(options.confirmText));
    tree.finish();
    return {modal: tree.modal, folder, name, problem, confirm, cancel};
}
