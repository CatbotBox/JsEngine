import {lineColumns} from "../text/textColumns";
import {isCheckable, UI_MENU_ITEM_KINDS} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import type {UiMenuTheme} from "./uiMenuTheme";

export const MENU_CHECK_GAP_COLUMNS = 1;
export const MENU_SHORTCUT_GAP_COLUMNS = 2;
export const MENU_SUBMENU_GAP_COLUMNS = 1;

const NO_COLUMNS = 0;
const NO_SHORTCUT = "";

export function menuCheckColumns(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>): number {
    return items.some(isCheckable) ? lineColumns(theme.checkGlyph) + MENU_CHECK_GAP_COLUMNS : NO_COLUMNS;
}

export function menuShortcutColumns(items: readonly UiMenuItem[]): number {
    let widest = NO_COLUMNS;
    for (const item of items) widest = Math.max(widest, lineColumns(item.shortcut ?? NO_SHORTCUT));
    return widest;
}

export function menuSubmenuColumns(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>): number {
    const hasSubmenu = items.some(item => item.kind === UI_MENU_ITEM_KINDS.submenu);
    return hasSubmenu ? MENU_SUBMENU_GAP_COLUMNS + lineColumns(theme.submenuGlyph) : NO_COLUMNS;
}

export function menuTrailingColumns(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>): number {
    const shortcut = menuShortcutColumns(items);
    const shortcutZone = shortcut > NO_COLUMNS ? MENU_SHORTCUT_GAP_COLUMNS + shortcut : NO_COLUMNS;
    return shortcutZone + menuSubmenuColumns(items, theme);
}
