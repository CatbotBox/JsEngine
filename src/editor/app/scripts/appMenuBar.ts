import {commandEntry, MENU_SEPARATOR} from "../../model/commandMenuEntries";
import {editorMenuBar, FILE_MENU_LABEL, WINDOW_MENU_LABEL} from "../../model/editorMenuBar";
import type {MenuBarMenu} from "../../model/editorMenuBar";
import type {EditorAppCommands} from "./editorAppCommands";

export const BLUEPRINT_MENU_LABEL = "Blueprint";

const BLUEPRINT_MENU_ID = "blueprint";
const NOT_FOUND = -1;

function withQuit(menu: MenuBarMenu, commands: EditorAppCommands): MenuBarMenu {
    if (menu.label !== FILE_MENU_LABEL) return menu;
    return {id: menu.id, label: menu.label, entries: () => [...menu.entries(), MENU_SEPARATOR, commandEntry(commands.quit)]};
}

function blueprintMenu(commands: EditorAppCommands): MenuBarMenu {
    const blueprint = commands.blueprint;
    return {
        id: BLUEPRINT_MENU_ID,
        label: BLUEPRINT_MENU_LABEL,
        entries: () => [
            commandEntry(blueprint.addNode),
            MENU_SEPARATOR,
            commandEntry(blueprint.copy),
            commandEntry(blueprint.paste),
            commandEntry(blueprint.duplicate),
            commandEntry(blueprint.remove),
            MENU_SEPARATOR,
            commandEntry(blueprint.selectAll),
            commandEntry(blueprint.frame),
            commandEntry(blueprint.frameAll),
            MENU_SEPARATOR,
            commandEntry(blueprint.zoomIn),
            commandEntry(blueprint.zoomOut),
            commandEntry(blueprint.resetZoom),
            MENU_SEPARATOR,
            commandEntry(blueprint.toggleBreakpoint),
            MENU_SEPARATOR,
            commandEntry(blueprint.save),
        ],
    };
}

export function editorAppMenuBar(commands: EditorAppCommands): MenuBarMenu[] {
    const menus = editorMenuBar(commands).map(menu => withQuit(menu, commands));
    const window = menus.findIndex(menu => menu.label === WINDOW_MENU_LABEL);
    const at = window === NOT_FOUND ? menus.length : window;
    return [...menus.slice(0, at), blueprintMenu(commands), ...menus.slice(at)];
}
