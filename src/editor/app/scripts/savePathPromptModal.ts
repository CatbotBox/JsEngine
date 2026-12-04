import type {Entity, World} from "@jsengine/engine/core";
import {UiDropdown, UiTextField} from "@jsengine/engine/ui";
import type {SavePathOptions} from "../../model/editorPrompts";
import {savePathFolderIndex, savePathFolderLabels} from "../../model/savePathAnswers";
import {buttonParts, columnLayout, DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, fillWidth, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf} from "./dialogTree";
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
const FIELD_WIDTHS = {label: LABEL_WIDTH, control: FIELD_WIDTH};
const SELECTS_ON_FOCUS = true;

function nameRowParent(tree: DialogTree): Entity {
    const dialog = tree.look.dialog;
    if (dialog.fieldLabels === "beside") return tree.dialog;
    const block = tree.add(tree.dialog, "nameField", [columnLayout(dialog.fieldGap), fixedWidth(tree.contentWidth(LABEL_WIDTH + FIELD_WIDTH))]);
    tree.add(block, "nameLabel", [textOf(NAME_LABEL)]);
    return block;
}

function spawnName(tree: DialogTree, options: SavePathOptions): Entity {
    const field = Object.assign(new UiTextField(), {text: options.name, selectOnFocus: SELECTS_ON_FOCUS});
    const beside = tree.look.dialog.fieldLabels === "beside";
    const row = tree.add(nameRowParent(tree), "nameRow", beside ? [rowLayout(DIALOG_ROW_GAP)] : [rowLayout(DIALOG_ROW_GAP), fillWidth()]);
    if (beside) tree.add(row, "nameLabel", [textOf(NAME_LABEL), fixedWidth(LABEL_WIDTH)]);
    const name = tree.add(row, "name", [field, beside ? fixedWidth(FIELD_WIDTH) : fillWidth()]);
    tree.add(row, "extension", [textOf(options.extension)]);
    return name;
}

export function spawnSavePathPromptModal(world: World, options: SavePathOptions): SavePathPromptModal {
    const tree = new DialogTree(world, PROMPT_NAME, options.title);
    const folderChoices = Object.assign(new UiDropdown(), {options: savePathFolderLabels(options), selected: savePathFolderIndex(options)});
    const folder = tree.field(tree.dialog, "folder", FOLDER_LABEL, FIELD_WIDTHS, [folderChoices]);
    const name = spawnName(tree, options);
    const problem = tree.add(tree.dialog, "problem", [textOf(NO_TEXT, tree.look.problem)]);
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    const confirm = tree.add(buttons, "confirm", primaryButtonParts(options.confirmText, tree.look));
    tree.finish();
    return {modal: tree.modal, folder, name, problem, confirm, cancel};
}
