import {MENU_SEPARATOR, withTidySeparators} from "../model/commandMenuEntries";
import type {CommandMenuEntry, MenuEntry} from "../model/commandMenuEntries";
import {showPopupMenu} from "./popupMenu";
import type {MenuItem, PopupMenuOptions} from "./popupMenu";

function commandItem(entry: CommandMenuEntry): MenuItem {
    const state = entry.state();
    return {
        label: entry.label ?? state.label,
        disabled: !state.enabled,
        commandId: entry.commandId,
        ...(entry.choiceIndex === undefined ? {} : {choiceIndex: entry.choiceIndex}),
        run: () => entry.run(),
        ...(state.shortcutText === undefined ? {} : {shortcut: state.shortcutText}),
        ...(state.reason === undefined ? {} : {title: state.reason}),
        ...(state.checked === undefined ? {} : {checked: state.checked}),
    };
}

export function menuItemsOf(entries: readonly MenuEntry[]): MenuItem[] {
    return withTidySeparators(entries).map((entry): MenuItem => {
        if (entry === MENU_SEPARATOR) return MENU_SEPARATOR;
        if (entry.kind === "command") return commandItem(entry);
        const checked = entry.checked?.();
        return {id: entry.id, label: entry.label, items: menuItemsOf(entry.entries), ...(checked === undefined ? {} : {checked})};
    });
}

export function showCommandMenu(document: Document, clientX: number, clientY: number, entries: readonly MenuEntry[], options?: PopupMenuOptions): void {
    showPopupMenu(document, clientX, clientY, menuItemsOf(entries), options);
}
