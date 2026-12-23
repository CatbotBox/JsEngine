import type {Entity, World} from "@jsengine/engine/core";
import {UiList} from "@jsengine/engine/ui";
import type {BrowsedDirectory} from "../../project/projectServerApi";
import {buttonParts, DIALOG_BUTTON_GAP, DialogTree, fixedSize, fixedWidth, NO_TEXT, primaryButtonParts, rowLayout, textOf, wrappedTextParts} from "./dialogTree";
import type {ShownDialog} from "./dialogSystem";
import {EditorAppFolderList} from "./folderBrowserComponents";
import {fieldBox} from "./inspectorDrawer";
import {CANCEL_TEXT} from "./textPromptModal";

export interface FolderPlace {
    readonly button: Entity;
    readonly path: string;
}

export interface FolderBrowserModal extends ShownDialog {
    readonly path: Entity;
    readonly places: readonly FolderPlace[];
    readonly list: Entity;
    readonly problem: Entity;
    readonly cancel: Entity;
    readonly choose: Entity;
}

export const FOLDER_BROWSER_TITLE = "Choose a folder";
export const CHOOSE_FOLDER_TEXT = "Choose";

const DIALOG_NAME = "folderBrowser";
const CONTENT_WIDTH = 64;
const LIST_ROWS = 16;

export function spawnFolderBrowserModal(world: World, roots: readonly BrowsedDirectory[]): FolderBrowserModal {
    const tree = new DialogTree(world, DIALOG_NAME, FOLDER_BROWSER_TITLE);
    const placeRow = tree.add(tree.dialog, "places", [rowLayout(DIALOG_BUTTON_GAP)]);
    const places = roots.map(({name, path}, index) => ({path, button: tree.add(placeRow, `place${index}`, buttonParts(name))}));
    const path = tree.add(tree.dialog, "path", [Object.assign(textOf(NO_TEXT), {overflow: "ellipsis"}), fixedWidth(CONTENT_WIDTH)]);
    const list = tree.add(tree.dialog, "list", [new UiList(), new EditorAppFolderList(), fieldBox(world), fixedSize(CONTENT_WIDTH, LIST_ROWS)]);
    const problem = tree.add(tree.dialog, "problem", wrappedTextParts(NO_TEXT, CONTENT_WIDTH, tree.look.problem));
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end"), fixedWidth(CONTENT_WIDTH)]);
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    const choose = tree.add(buttons, "choose", primaryButtonParts(CHOOSE_FOLDER_TEXT, tree.look));
    tree.finish();
    return {modal: tree.modal, firstFocus: list, path, places, list, problem, cancel, choose};
}
