import {filterPaletteEntries, PALETTE_CATEGORY_SEPARATOR, PALETTE_PLACEHOLDER, paletteEntries, paletteEntryText} from "../model/commandPaletteEntries";
import type {PaletteEntry} from "../model/commandPaletteEntries";
import type {CommandRegistry} from "../model/commandRegistry";
import {COMMAND_HOOK, COMMAND_PALETTE_HOOK, COMMAND_PALETTE_SEARCH_HOOK} from "../project/editorUiHooks";
import {createElement, isDomNode, isHtmlElement} from "./dom";
import {closePopupMenu} from "./popupMenu";

const NO_MATCH_TEXT = "No command matches";
const HIGHLIGHT_CLASS = "highlighted";
const DISABLED_CLASS = "disabled";
const ESCAPE_KEY = "Escape";
const ARIA_SELECTED = "aria-selected";
const HIGHLIGHTED = true;
const NOT_HIGHLIGHTED = false;
const openPalettes = new WeakMap<Document, () => void>();

export function isCommandPaletteOpen(document: Document): boolean {
    return openPalettes.has(document);
}

export function closeCommandPalette(document: Document): void {
    openPalettes.get(document)?.();
}

export function showCommandPalette(document: Document, registry: CommandRegistry): void {
    closeCommandPalette(document);
    closePopupMenu(document);
    const previousFocus = document.activeElement;
    const entries = paletteEntries(registry.all());
    const palette = createElement(document, "div", "command-palette");
    palette.setAttribute("role", "dialog");
    palette.setAttribute("aria-label", "Command palette");
    palette.setAttribute(COMMAND_PALETTE_HOOK, "");
    const search = createElement(document, "input", "field-input command-palette-search");
    search.type = "search";
    search.spellcheck = false;
    search.placeholder = PALETTE_PLACEHOLDER;
    search.setAttribute("aria-label", PALETTE_PLACEHOLDER);
    search.setAttribute(COMMAND_PALETTE_SEARCH_HOOK, "");
    const list = createElement(document, "div", "command-palette-list");
    list.setAttribute("role", "listbox");
    palette.append(search, list);

    let shown: {readonly entry: PaletteEntry, readonly element: HTMLElement}[] = [];
    let highlighted = 0;

    const close = (): void => {
        if (openPalettes.get(document) !== close) return;
        openPalettes.delete(document);
        palette.remove();
        document.removeEventListener("pointerdown", onOutside, true);
        if (isHtmlElement(previousFocus) && previousFocus.isConnected) previousFocus.focus();
    };
    const onOutside = (event: Event): void => {
        if (isDomNode(event.target) && palette.contains(event.target)) return;
        close();
    };
    const choose = (entry: PaletteEntry): void => {
        if (!entry.enabled) return;
        close();
        entry.run();
    };
    const highlight = (index: number): void => {
        shown[highlighted]?.element.classList.remove(HIGHLIGHT_CLASS);
        shown[highlighted]?.element.setAttribute(ARIA_SELECTED, String(NOT_HIGHLIGHTED));
        highlighted = Math.max(0, Math.min(index, shown.length - 1));
        const current = shown[highlighted];
        current?.element.classList.add(HIGHLIGHT_CLASS);
        current?.element.setAttribute(ARIA_SELECTED, String(HIGHLIGHTED));
        current?.element.scrollIntoView({block: "nearest"});
    };
    const itemElement = (entry: PaletteEntry): HTMLElement => {
        const element = createElement(document, "button", "command-palette-item");
        element.type = "button";
        element.setAttribute("role", "option");
        element.setAttribute(COMMAND_HOOK, entry.commandId);
        element.setAttribute(ARIA_SELECTED, String(NOT_HIGHLIGHTED));
        element.setAttribute("aria-disabled", String(!entry.enabled));
        element.classList.toggle(DISABLED_CLASS, !entry.enabled);
        const text = createElement(document, "span", "command-palette-text");
        text.append(createElement(document, "span", "command-palette-category", `${entry.category}${PALETTE_CATEGORY_SEPARATOR}`), createElement(document, "span", "command-palette-label", entry.label));
        if (entry.reason !== undefined) text.append(createElement(document, "span", "command-palette-reason", entry.reason));
        element.append(text);
        if (entry.shortcutText !== undefined) element.append(createElement(document, "span", "command-palette-shortcut", entry.shortcutText));
        element.title = entry.reason ?? paletteEntryText(entry);
        element.addEventListener("pointerdown", event => event.preventDefault());
        element.addEventListener("click", () => choose(entry));
        return element;
    };
    const render = (): void => {
        const matching = filterPaletteEntries(entries, search.value);
        if (matching.length === 0) {
            shown = [];
            list.replaceChildren(createElement(document, "p", "command-palette-empty", NO_MATCH_TEXT));
            return;
        }
        shown = matching.map(entry => ({entry, element: itemElement(entry)}));
        list.replaceChildren(...shown.map(item => item.element));
        highlighted = 0;
        highlight(0);
    };

    search.addEventListener("input", render);
    search.addEventListener("keydown", event => {
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                highlight(highlighted + 1);
                return;
            case "ArrowUp":
                event.preventDefault();
                highlight(highlighted - 1);
                return;
            case "Enter": {
                event.preventDefault();
                const current = shown[highlighted];
                if (current !== undefined) choose(current.entry);
                return;
            }
            case ESCAPE_KEY:
                event.preventDefault();
                event.stopPropagation();
                close();
                return;
        }
    });

    render();
    document.body.append(palette);
    openPalettes.set(document, close);
    document.addEventListener("pointerdown", onOutside, true);
    search.focus();
}
