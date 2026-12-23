import {wrappedIndex} from "../../math/wrappedIndex";
import {isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";

export type UiMenuItemKind = "item" | "checkbox" | "separator" | "submenu";

export const UI_MENU_ITEM_KINDS: Readonly<Record<UiMenuItemKind, UiMenuItemKind>> = {item: "item", checkbox: "checkbox", separator: "separator", submenu: "submenu"};

export interface UiMenuItemDetails {
    readonly shortcut?: string;
    readonly disabled?: boolean;
    readonly disabledReason?: string;
}

export interface UiMenuItem extends UiMenuItemDetails {
    readonly kind: UiMenuItemKind;
    readonly id: string;
    readonly label: string;
    readonly checked?: boolean;
    readonly items?: readonly UiMenuItem[];
}

export const NO_MENU_ITEMS: readonly UiMenuItem[] = [];

const NO_DETAILS: UiMenuItemDetails = {};
const NO_TEXT = "";
const NEXT_ROW = 1;
const PREVIOUS_ROW = -1;

export const UI_MENU_SEPARATOR: UiMenuItem = {kind: "separator", id: NO_TEXT, label: NO_TEXT};

export function menuItem(id: string, label: string, details: UiMenuItemDetails = NO_DETAILS): UiMenuItem {
    return {...details, kind: UI_MENU_ITEM_KINDS.item, id, label};
}

export function checkboxMenuItem(id: string, label: string, checked: boolean, details: UiMenuItemDetails = NO_DETAILS): UiMenuItem {
    return {...details, kind: UI_MENU_ITEM_KINDS.checkbox, id, label, checked};
}

export function submenuItem(id: string, label: string, items: readonly UiMenuItem[], details: UiMenuItemDetails = NO_DETAILS): UiMenuItem {
    return {...details, kind: UI_MENU_ITEM_KINDS.submenu, id, label, items};
}

export function isMenuSeparator(item: UiMenuItem): boolean {
    return item.kind === UI_MENU_ITEM_KINDS.separator;
}

export function isMenuItemEnabled(item: UiMenuItem): boolean {
    return !isMenuSeparator(item) && item.disabled !== true;
}

export function opensSubmenu(item: UiMenuItem): boolean {
    return item.kind === UI_MENU_ITEM_KINDS.submenu && isMenuItemEnabled(item) && submenuItemsOf(item).length > 0;
}

export function choosesMenuItem(item: UiMenuItem): boolean {
    return item.kind !== UI_MENU_ITEM_KINDS.submenu && isMenuItemEnabled(item);
}

export function submenuItemsOf(item: UiMenuItem): readonly UiMenuItem[] {
    return item.items ?? NO_MENU_ITEMS;
}

export function isCheckable(item: UiMenuItem): boolean {
    return item.kind === UI_MENU_ITEM_KINDS.checkbox || item.checked === true;
}

export function menuLabelOf(items: readonly UiMenuItem[], index: number): string {
    const item = items[index];
    return isMenuSeparator(item) ? NO_TEXT : item.label;
}

export function steppedMenuRow(items: readonly UiMenuItem[], from: number, step: number): number {
    const count = items.length;
    let index = isRowIndex(from, count) ? from : step > 0 ? count - 1 : 0;
    for (let tried = 0; tried < count; tried++) {
        index = wrappedIndex(index + step, count);
        if (!isMenuSeparator(items[index])) return index;
    }
    return NO_ROW_INDEX;
}

export function firstMenuRow(items: readonly UiMenuItem[]): number {
    return steppedMenuRow(items, NO_ROW_INDEX, NEXT_ROW);
}

export function lastMenuRow(items: readonly UiMenuItem[]): number {
    return steppedMenuRow(items, NO_ROW_INDEX, PREVIOUS_ROW);
}

export function nextMenuRow(items: readonly UiMenuItem[], from: number): number {
    return steppedMenuRow(items, from, NEXT_ROW);
}

export function previousMenuRow(items: readonly UiMenuItem[], from: number): number {
    return steppedMenuRow(items, from, PREVIOUS_ROW);
}
