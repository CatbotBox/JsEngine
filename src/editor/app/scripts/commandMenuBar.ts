import type {UiMenuBarMenu, UiMenuItem} from "@jsengine/engine/ui";
import type {MenuBarMenu} from "../../model/editorMenuBar";
import {CommandUiMenu} from "./commandMenuItems";

const MENU_ID_SEPARATOR = "/";

function sameItem(a: UiMenuItem, b: UiMenuItem): boolean {
    return a.kind === b.kind && a.id === b.id && a.label === b.label && a.checked === b.checked && a.disabled === b.disabled
        && a.disabledReason === b.disabledReason && a.shortcut === b.shortcut && sameMenuItems(a.items ?? [], b.items ?? []);
}

export function sameMenuItems(a: readonly UiMenuItem[], b: readonly UiMenuItem[]): boolean {
    return a.length === b.length && a.every((item, index) => sameItem(item, b[index]));
}

export function sameMenuBarMenus(a: readonly UiMenuBarMenu[], b: readonly UiMenuBarMenu[]): boolean {
    return a.length === b.length && a.every((menu, index) => menu.label === b[index].label && sameMenuItems(menu.items, b[index].items));
}

export class CommandUiMenuBar {
    public readonly menus: readonly UiMenuBarMenu[];
    private readonly _menus: readonly CommandUiMenu[];

    public constructor(menus: readonly MenuBarMenu[]) {
        this._menus = menus.map(menu => new CommandUiMenu(menu.entries(), `${menu.id}${MENU_ID_SEPARATOR}`));
        this.menus = menus.map((menu, index) => ({label: menu.label, items: this._menus[index].items}));
    }

    public run(id: string): boolean {
        return this._menus.some(menu => menu.run(id));
    }
}
