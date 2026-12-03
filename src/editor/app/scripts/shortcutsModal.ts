import type {Entity, World} from "@jsengine/engine/core";
import {UiScroll, UiTextField} from "@jsengine/engine/ui";
import {CLOSE_TEXT} from "../../model/preferencesTexts";
import {DIALOG_BUTTON_GAP, DIALOG_ROW_GAP, DialogTree, fixedSize, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";

export interface ShortcutsModal extends ShownDialog {
    readonly search: Entity;
    readonly categories: Entity;
    readonly labels: Entity;
    readonly keys: Entity;
    readonly empty: Entity;
    readonly close: Entity;
}

export const SHORTCUTS_TITLE = "Keyboard Shortcuts";
export const SHORTCUTS_SEARCH_PLACEHOLDER = "Search commands and keys";

const DIALOG_NAME = "shortcuts";
const CATEGORY_WIDTH = 10;
const LABEL_WIDTH = 34;
const KEYS_WIDTH = 28;
const LIST_HEIGHT = 20;
const COLUMN_GAPS = 2;
const SCROLLBAR_WIDTH = 1;
const LIST_WIDTH = CATEGORY_WIDTH + LABEL_WIDTH + KEYS_WIDTH + COLUMN_GAPS * DIALOG_ROW_GAP + SCROLLBAR_WIDTH;

export function spawnShortcutsModal(world: World): ShortcutsModal {
    const tree = new DialogTree(world, DIALOG_NAME, SHORTCUTS_TITLE);
    const search = tree.add(tree.dialog, "search", [Object.assign(new UiTextField(), {placeholder: SHORTCUTS_SEARCH_PLACEHOLDER}), fixedWidth(LIST_WIDTH)]);
    const list = tree.add(tree.dialog, "list", [new UiScroll(), rowLayout(DIALOG_ROW_GAP, "start", "start"), fixedSize(LIST_WIDTH, LIST_HEIGHT)]);
    const categories = tree.add(list, "categories", [textOf(NO_TEXT, tree.look.note), fixedWidth(CATEGORY_WIDTH)]);
    const labels = tree.add(list, "labels", [textOf(NO_TEXT), fixedWidth(LABEL_WIDTH)]);
    const keys = tree.add(list, "keys", [textOf(NO_TEXT), fixedWidth(KEYS_WIDTH)]);
    const empty = tree.add(tree.dialog, "empty", [textOf(NO_TEXT, tree.look.note)]);
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const close = tree.add(buttons, "close", primaryButtonParts(CLOSE_TEXT, tree.look));
    tree.finish();
    return {modal: tree.modal, firstFocus: search, search, categories, labels, keys, empty, close};
}
