import {createButton, createElement, isHtmlElement} from "./dom";
import {MODAL_ACTION_HOOK, MODAL_HOOK, MODAL_INPUT_HOOK} from "../project/editorUiHooks";
import type {ModalAction, ModalKind} from "../project/editorUiHooks";
import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "../model/editorPrompts";
import {savePathAnswerOf, savePathFolderLabels} from "../model/savePathAnswers";
import type {SchemaKeyAnswer, SchemaKeyOptions} from "../model/schemaKeyPrompt";
import {askForSchemaKey} from "./schemaKeyDialog";

const CANCEL_TEXT = "Cancel";
const CONFIRM_ACTION: ModalAction = "confirm";
const CANCEL_ACTION: ModalAction = "cancel";

export interface Modal {
    readonly dialog: HTMLElement;
    readonly buttons: HTMLElement;

    close(): void;
}

export function modalActionButton(button: HTMLButtonElement, action: ModalAction): HTMLButtonElement {
    button.setAttribute(MODAL_ACTION_HOOK, action);
    return button;
}

export function openModal(document: Document, title: string, kind: ModalKind, onCancel: () => void): Modal {
    const previousFocus = document.activeElement;
    const backdrop = createElement(document, "div", "editor-modal-backdrop");
    const dialog = createElement(document, "div", "editor-modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", title);
    dialog.setAttribute(MODAL_HOOK, kind);
    const heading = createElement(document, "h2", "editor-modal-title", title);
    const buttons = createElement(document, "div", "editor-modal-buttons");
    dialog.append(heading, buttons);
    backdrop.append(dialog);
    const onKeyDown = (event: KeyboardEvent): void => {
        event.stopPropagation();
        if (event.key !== "Escape") return;
        event.preventDefault();
        onCancel();
    };
    backdrop.addEventListener("keydown", onKeyDown);
    backdrop.addEventListener("pointerdown", event => {
        if (event.target === backdrop) onCancel();
    });
    document.body.append(backdrop);
    return {
        dialog,
        buttons,
        close: () => {
            backdrop.remove();
            if (isHtmlElement(previousFocus)) previousFocus.focus();
        },
    };
}

export function askForText(document: Document, options: TextPromptOptions): Promise<string | undefined> {
    return new Promise(resolve => {
        let settled = false;
        const finish = (value: string | undefined): void => {
            if (settled) return;
            settled = true;
            modal.close();
            resolve(value);
        };
        const modal = openModal(document, options.title, "text", () => finish(undefined));
        const label = createElement(document, "label", "editor-modal-field");
        const input = createElement(document, "input", "field-input");
        input.setAttribute(MODAL_INPUT_HOOK, "");
        input.type = "text";
        input.spellcheck = false;
        input.value = options.initialValue;
        const problem = createElement(document, "p", "editor-modal-problem");
        problem.hidden = true;
        label.append(createElement(document, "span", "", options.label), input);
        const submit = (): void => {
            const reason = options.validate?.(input.value);
            if (reason !== undefined) {
                problem.textContent = reason;
                problem.hidden = false;
                return;
            }
            finish(input.value);
        };
        input.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
        });
        modal.dialog.insertBefore(label, modal.buttons);
        modal.dialog.insertBefore(problem, modal.buttons);
        modal.buttons.append(
            modalActionButton(createButton(document, {className: "", text: CANCEL_TEXT, title: CANCEL_TEXT, onClick: () => finish(undefined)}), CANCEL_ACTION),
            modalActionButton(createButton(document, {className: "primary", text: options.confirmText, title: options.confirmText, onClick: submit}), CONFIRM_ACTION),
        );
        input.focus();
        input.select();
    });
}

export function askForSavePath(document: Document, options: SavePathOptions): Promise<ChosenSavePath | undefined> {
    return new Promise(resolve => {
        let settled = false;
        const finish = (value: ChosenSavePath | undefined): void => {
            if (settled) return;
            settled = true;
            modal.close();
            resolve(value);
        };
        const modal = openModal(document, options.title, "savePath", () => finish(undefined));
        const folderLabel = createElement(document, "label", "editor-modal-field");
        const folder = createElement(document, "select", "field-input");
        const labels = savePathFolderLabels(options);
        for (const [index, path] of options.folders.entries()) {
            const option = createElement(document, "option", "", labels[index]);
            option.value = path;
            folder.append(option);
        }
        folder.value = options.folder;
        folderLabel.append(createElement(document, "span", "", "Folder"), folder);
        const nameLabel = createElement(document, "label", "editor-modal-field");
        const nameRow = createElement(document, "span", "editor-modal-name");
        const name = createElement(document, "input", "field-input");
        name.setAttribute(MODAL_INPUT_HOOK, "");
        name.type = "text";
        name.spellcheck = false;
        name.value = options.name;
        nameRow.append(name, createElement(document, "span", "editor-modal-extension", options.extension));
        nameLabel.append(createElement(document, "span", "", "Name"), nameRow);
        const problem = createElement(document, "p", "editor-modal-problem");
        problem.hidden = true;
        const submit = (): void => {
            const answer = savePathAnswerOf(options, folder.value, name.value);
            if (answer.kind === "problem") {
                problem.textContent = answer.problem;
                problem.hidden = false;
                return;
            }
            finish(answer.chosen);
        };
        name.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
        });
        for (const element of [folderLabel, nameLabel, problem]) modal.dialog.insertBefore(element, modal.buttons);
        modal.buttons.append(
            modalActionButton(createButton(document, {className: "", text: CANCEL_TEXT, title: CANCEL_TEXT, onClick: () => finish(undefined)}), CANCEL_ACTION),
            modalActionButton(createButton(document, {className: "primary", text: options.confirmText, title: options.confirmText, onClick: submit}), CONFIRM_ACTION),
        );
        name.focus();
        name.select();
    });
}

export function askForChoice<T>(document: Document, options: ChoiceOptions<T>): Promise<T | undefined> {
    return new Promise(resolve => {
        let settled = false;
        const finish = (value: T | undefined): void => {
            if (settled) return;
            settled = true;
            modal.close();
            resolve(value);
        };
        const modal = openModal(document, options.title, "choice", () => finish(undefined));
        modal.dialog.insertBefore(createElement(document, "p", "editor-modal-message", options.message), modal.buttons);
        let primary: HTMLButtonElement | undefined;
        for (const choice of options.choices) {
            const button = createButton(document, {className: choice.primary === true ? "primary" : "", text: choice.label, title: choice.label, onClick: () => finish(choice.value)});
            if (choice.primary === true) primary = button;
            modal.buttons.append(button);
        }
        modal.buttons.append(modalActionButton(createButton(document, {className: "", text: CANCEL_TEXT, title: CANCEL_TEXT, onClick: () => finish(undefined)}), CANCEL_ACTION));
        (primary ?? modal.buttons.querySelector("button"))?.focus();
    });
}

export class DialogPrompts implements EditorPrompts {
    public constructor(private readonly dialogDocument: () => Document) {
    }

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        return askForText(this.dialogDocument(), options);
    }

    public askForSavePath(options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        return askForSavePath(this.dialogDocument(), options);
    }

    public askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined> {
        return askForChoice(this.dialogDocument(), options);
    }

    public askForSchemaKey(options: SchemaKeyOptions): Promise<SchemaKeyAnswer | undefined> {
        return askForSchemaKey(this.dialogDocument(), options);
    }
}
