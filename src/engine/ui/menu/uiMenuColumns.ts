import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {isCheckable, isMenuSeparator, UI_MENU_ITEM_KINDS} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {UI_MENU_SHORTCUT_LAYOUTS} from "./uiMenuTheme";
import type {UiMenuTheme} from "./uiMenuTheme";

export {MENU_SHORTCUT_GAP_COLUMNS} from "./uiMenuTheme";

export const MENU_CHECK_GAP_COLUMNS = 1;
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
    const shortcutZone = shortcut > NO_COLUMNS ? theme.shortcutGap + shortcut : NO_COLUMNS;
    return shortcutZone + menuSubmenuColumns(items, theme);
}

export function laysOutShortcutsByRow(theme: Readonly<UiMenuTheme>): boolean {
    return theme.shortcutLayout === UI_MENU_SHORTCUT_LAYOUTS.row;
}

export function menuRowArrowUnits(item: UiMenuItem, theme: Readonly<UiMenuTheme>): number {
    return item.kind === UI_MENU_ITEM_KINDS.submenu ? lineWidthUnits(theme.submenuGlyph, COLUMN_METRICS) : NO_COLUMNS;
}

export function menuRowTrailingUnits(item: UiMenuItem, theme: Readonly<UiMenuTheme>, metrics: UiTextMetrics): number {
    if (isMenuSeparator(item)) return NO_COLUMNS;
    const trailing = lineWidthUnits(item.shortcut ?? NO_SHORTCUT, metrics) + menuRowArrowUnits(item, theme);
    return trailing > NO_COLUMNS ? theme.shortcutGap + trailing : NO_COLUMNS;
}

export function menuTrailingUnitsByRow(items: readonly UiMenuItem[], theme: Readonly<UiMenuTheme>, metrics: UiTextMetrics): number[] {
    if (laysOutShortcutsByRow(theme)) return items.map(item => menuRowTrailingUnits(item, theme, metrics));
    const trailing = menuTrailingUnits(items, theme, metrics);
    return items.map(() => trailing);
}
