import {menuItem, submenuItem, UI_MENU_SEPARATOR} from "@jsengine/engine/ui";
import type {UiMenuItem, UiMenuItemDetails} from "@jsengine/engine/ui";

const NO_NODE_DETAILS: UiMenuItemDetails = {disabled: true, disabledReason: "Open the menu on a node to rename, delete or add next to it"};
const ANY_NODE_DETAILS: UiMenuItemDetails = {};

export const RENAME_NODE_ID = "tree.rename";
export const DELETE_NODE_ID = "tree.delete";
export const ADD_CHILD_NODE_ID = "tree.add.child";
export const ADD_SIBLING_NODE_ID = "tree.add.sibling";
export const ADD_ROOT_NODE_ID = "tree.add.root";

export function galleryNodeMenu(onNode: boolean): UiMenuItem[] {
    const nodeDetails = onNode ? ANY_NODE_DETAILS : NO_NODE_DETAILS;
    return [
        menuItem(RENAME_NODE_ID, "Rename", {...nodeDetails, shortcut: "F2"}),
        menuItem(DELETE_NODE_ID, "Delete", nodeDetails),
        UI_MENU_SEPARATOR,
        menuItem("tree.paste", "Paste", {shortcut: "Ctrl+V", disabled: true, disabledReason: "Nothing to paste: the gallery has no clipboard"}),
        UI_MENU_SEPARATOR,
        submenuItem("tree.add", "Add", [
            menuItem(ADD_CHILD_NODE_ID, "Child Node", nodeDetails),
            menuItem(ADD_SIBLING_NODE_ID, "Sibling Node", nodeDetails),
            menuItem(ADD_ROOT_NODE_ID, "Root Node"),
        ]),
    ];
}
