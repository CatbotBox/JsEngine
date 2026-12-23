import {describe, expect, test} from "../../testing/harness";
import {checkboxMenuItem, choosesMenuItem, menuItem, opensSubmenu, steppedMenuRow, submenuItem, UI_MENU_SEPARATOR} from "./uiMenuItem";

describe("menu items", () => {
    test("leaves choose and enabled submenus with items open; disabled items, separators and empty submenus do neither", () => {
        const disabled = menuItem("x", "X", {disabled: true});
        const submenu = submenuItem("s", "S", [menuItem("t", "T")]);
        const kinds = [menuItem("a", "A"), checkboxMenuItem("c", "C", false), disabled, UI_MENU_SEPARATOR, submenu, submenuItem("e", "E", []), {...submenu, disabled: true}];
        expect(kinds.map(item => [choosesMenuItem(item), opensSubmenu(item)])).toEqual([
            [true, false], [true, false], [false, false], [false, false], [false, true], [false, false], [false, false],
        ]);
    });

    test("stepping skips separators and wraps, starts at the near end when no row is chosen, and finds nothing among separators alone", () => {
        const items = [menuItem("a", "A"), UI_MENU_SEPARATOR, menuItem("b", "B"), UI_MENU_SEPARATOR], none = -1;
        const steps = [[0, 1], [2, 1], [0, -1], [none, 1], [none, -1]];
        expect(steps.map(([from, step]) => steppedMenuRow(items, from, step))).toEqual([2, 0, 2, 0, 2]);
        expect(steppedMenuRow([UI_MENU_SEPARATOR, UI_MENU_SEPARATOR], none, 1)).toBe(none);
    });
});
