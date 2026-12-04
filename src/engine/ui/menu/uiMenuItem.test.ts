import {describe, expect, test} from "../../testing/harness";
import {COLUMN_METRICS} from "../text/textMetrics";
import {MENU_CHECK_GAP_COLUMNS, MENU_SHORTCUT_GAP_COLUMNS, MENU_SUBMENU_GAP_COLUMNS, menuCheckColumns, menuTrailingUnits} from "./uiMenuColumns";
import {
    checkboxMenuItem,
    choosesMenuItem,
    firstMenuRow,
    lastMenuRow,
    menuItem,
    nextMenuRow,
    opensSubmenu,
    previousMenuRow,
    submenuItem,
    UI_MENU_SEPARATOR,
} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {builtInUiMenuTheme} from "./uiMenuTheme";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

const SEPARATED: readonly UiMenuItem[] = [UI_MENU_SEPARATOR, menuItem("a", "A"), UI_MENU_SEPARATOR, menuItem("b", "B"), UI_MENU_SEPARATOR];
const NO_SEPARATORS_FIRST = 1, NO_SEPARATORS_LAST = 3;

describe("menu items", () => {
    test("row steps wrap past both ends and skip separators; nothing highlighted steps to the first or last", () => {
        expect([firstMenuRow(SEPARATED), lastMenuRow(SEPARATED)]).toEqual([NO_SEPARATORS_FIRST, NO_SEPARATORS_LAST]);
        expect([nextMenuRow(SEPARATED, NO_SEPARATORS_LAST), previousMenuRow(SEPARATED, NO_SEPARATORS_FIRST)]).toEqual([NO_SEPARATORS_FIRST, NO_SEPARATORS_LAST]);
        expect([nextMenuRow(SEPARATED, NO_ROW_INDEX), previousMenuRow(SEPARATED, NO_ROW_INDEX)]).toEqual([NO_SEPARATORS_FIRST, NO_SEPARATORS_LAST]);
        expect([firstMenuRow([]), firstMenuRow([UI_MENU_SEPARATOR])]).toEqual([NO_ROW_INDEX, NO_ROW_INDEX]);
    });

    test("leaves choose and enabled submenus with items open; disabled items, separators and empty submenus do neither", () => {
        const disabled = menuItem("x", "X", {disabled: true});
        const submenu = submenuItem("s", "S", [menuItem("t", "T")]);
        const kinds = [menuItem("a", "A"), checkboxMenuItem("c", "C", false), disabled, UI_MENU_SEPARATOR, submenu, submenuItem("e", "E", []), {...submenu, disabled: true}];
        expect(kinds.map(item => [choosesMenuItem(item), opensSubmenu(item)])).toEqual([
            [true, false], [true, false], [false, false], [false, false], [false, true], [false, false], [false, false],
        ]);
    });

    test("a menu reserves a check column only when an item is checkable, and trailing columns for the widest shortcut and the submenu arrow", () => {
        const theme = builtInUiMenuTheme();
        const plain = [menuItem("a", "A"), menuItem("b", "B", {shortcut: "Ctrl+B"})];
        expect([menuCheckColumns(plain, theme), menuTrailingUnits(plain, theme, COLUMN_METRICS)]).toEqual([0, MENU_SHORTCUT_GAP_COLUMNS + "Ctrl+B".length]);
        const checkedWithArrow = [checkboxMenuItem("c", "C", false), submenuItem("s", "S", [menuItem("t", "T")])];
        expect([menuCheckColumns(checkedWithArrow, theme), menuTrailingUnits(checkedWithArrow, theme, COLUMN_METRICS)])
            .toEqual([theme.checkGlyph.length + MENU_CHECK_GAP_COLUMNS, MENU_SUBMENU_GAP_COLUMNS + theme.submenuGlyph.length]);
    });
});
