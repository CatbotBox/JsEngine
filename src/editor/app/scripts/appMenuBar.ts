import {commandEntry, MENU_SEPARATOR} from "../../model/commandMenuEntries";
import {editorMenuBar, FILE_MENU_LABEL} from "../../model/editorMenuBar";
import type {MenuBarMenu} from "../../model/editorMenuBar";
import type {EditorAppCommands} from "./editorAppCommands";

function withQuit(menu: MenuBarMenu, commands: EditorAppCommands): MenuBarMenu {
    if (menu.label !== FILE_MENU_LABEL) return menu;
    return {id: menu.id, label: menu.label, entries: () => [...menu.entries(), MENU_SEPARATOR, commandEntry(commands.quit)]};
}

export function editorAppMenuBar(commands: EditorAppCommands): MenuBarMenu[] {
    return editorMenuBar(commands).map(menu => withQuit(menu, commands));
}
