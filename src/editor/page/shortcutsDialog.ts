import type {RegisteredCommand} from "../model/commandRegistry";
import {SHORTCUT_SEPARATOR, shortcutRows} from "../model/shortcutRows";
import {modalActionButton, openModal} from "./dialogs";
import {createButton, createElement} from "./dom";

const DIALOG_TITLE = "Keyboard Shortcuts";
const CLOSE_TEXT = "Close";

export function showKeyboardShortcuts(document: Document, commands: readonly RegisteredCommand[]): void {
    const modal = openModal(document, DIALOG_TITLE, "shortcuts", () => modal.close());
    const table = createElement(document, "table", "shortcut-table");
    const body = createElement(document, "tbody");
    for (const row of shortcutRows(commands)) {
        const element = createElement(document, "tr");
        element.append(
            createElement(document, "td", "shortcut-category", row.category),
            createElement(document, "td", "shortcut-label", row.label),
            createElement(document, "td", "shortcut-keys", row.shortcuts.join(SHORTCUT_SEPARATOR)),
        );
        body.append(element);
    }
    table.append(body);
    const scroller = createElement(document, "div", "shortcut-table-scroller");
    scroller.append(table);
    modal.dialog.classList.add("shortcuts-dialog");
    modal.dialog.insertBefore(scroller, modal.buttons);
    const close = modalActionButton(createButton(document, {className: "primary", text: CLOSE_TEXT, title: CLOSE_TEXT, onClick: () => modal.close()}), "close");
    modal.buttons.append(close);
    close.focus();
}
