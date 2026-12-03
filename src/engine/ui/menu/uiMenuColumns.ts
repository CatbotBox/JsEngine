import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {isCheckable, UI_MENU_ITEM_KINDS} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import type {UiMenuTheme} from "./uiMenuTheme";

export const MENU_CHECK_GAP_COLUMNS = 1;
export const MENU_SHORTCUT_GAP_COLUMNS = 2;
export const MENU_SUBMENU_GAP_COLUMNS = 1;

const NO_COLUMNS = 0;
const NO_SHORTCUT = "";

export function menuCheckColumns(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>): number {
    return items.some(isCheckable) ? lineWidthUnits(theme.checkGlyph, COLUMN_METRICS) + MENU_CHECK_GAP_COLUMNS : NO_COLUMNS;
}

export function menuShortcutUnits(items: readonly UiMenuItem[], metrics: UiTextMetrics): number {
    let widest = NO_COLUMNS;
    for (const item of items) widest = Math.max(widest, lineWidthUnits(item.shortcut ?? NO_SHORTCUT, metrics));
    return widest;
}

export function menuSubmenuColumns(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>): number {
    const hasSubmenu = items.some(item => item.kind === UI_MENU_ITEM_KINDS.submenu);
    return hasSubmenu ? MENU_SUBMENU_GAP_COLUMNS + lineWidthUnits(theme.submenuGlyph, COLUMN_METRICS) : NO_COLUMNS;
}

export function menuTrailingUnits(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>, metrics: UiTextMetrics): number {
    const shortcut = menuShortcutUnits(items, metrics);
    const shortcutZone = shortcut > NO_COLUMNS ? MENU_SHORTCUT_GAP_COLUMNS + shortcut : NO_COLUMNS;
    return shortcutZone + menuSubmenuColumns(items, theme);
}
