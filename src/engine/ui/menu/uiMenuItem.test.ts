import {describe, expect, test} from "../../testing/harness";
import {checkboxMenuItem, choosesMenuItem, menuItem, opensSubmenu, submenuItem, UI_MENU_SEPARATOR} from "./uiMenuItem";

describe("menu items", () => {
    test("leaves choose and enabled submenus with items open; disabled items, separators and empty submenus do neither", () => {
        const disabled = menuItem("x", "X", {disabled: true});
        const submenu = submenuItem("s", "S", [menuItem("t", "T")]);
        const kinds = [menuItem("a", "A"), checkboxMenuItem("c", "C", false), disabled, UI_MENU_SEPARATOR, submenu, submenuItem("e", "E", []), {...submenu, disabled: true}];
        expect(kinds.map(item => [choosesMenuItem(item), opensSubmenu(item)])).toEqual([
            [true, false], [true, false], [false, false], [false, false], [false, true], [false, false], [false, false],
        ]);
    });
});
