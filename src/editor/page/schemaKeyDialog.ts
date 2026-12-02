import {choiceOfForm, detailOf, needsDetail} from "../model/schemaAuthoring";
import type {SchemaTypeChoice} from "../model/schemaTypeChoices";
import {optionIndexOf} from "../model/schemaTypeOptions";
import type {SchemaTypeOption} from "../model/schemaTypeOptions";
import {MODAL_INPUT_HOOK} from "../project/editorUiHooks";
import {modalActionButton, openModal} from "./dialogs";
import {createButton, createElement} from "./dom";
import {checkbox, labelled, typeSelect} from "./schemaDialogControls";

export interface SchemaKeyNameOptions {
    readonly initial: string;

    problem(key: string): string | undefined;
}

export interface SchemaKeyDialogOptions {
    readonly title: string;
    readonly confirmText: string;
    readonly keyName?: SchemaKeyNameOptions;
    readonly typeOptions: readonly SchemaTypeOption[];
    readonly initialChoice?: SchemaTypeChoice;
    readonly enumNameSuggestions: readonly string[];

    problem(choice: SchemaTypeChoice): string | undefined;
}

export interface SchemaKeyAnswer {
    readonly key: string;
    readonly choice: SchemaTypeChoice;
}

const ENUM_NAMES_LIST_ID = "schema-enum-names";
const ENUM_MEMBERS_PLACEHOLDER = "a|b|c or Name=value|...";
const ENGINE_ENUM_PLACEHOLDER = "Engine enum name, such as UiGlyphSourceKind";
const CANCEL_TEXT = "Cancel";
const FIRST_OPTION_INDEX = 0;

export function askForSchemaKey(document: Document, options: SchemaKeyDialogOptions): Promise<SchemaKeyAnswer | undefined> {
    return new Promise(resolve => {
        const modal = openModal(document, options.title, "schemaKey", () => finish(undefined));
        const finish = (answer: SchemaKeyAnswer | undefined): void => {
            modal.close();
            resolve(answer);
        };
        const initial = options.initialChoice;
        const selectedIndex = initial === undefined ? FIRST_OPTION_INDEX : Math.max(FIRST_OPTION_INDEX, optionIndexOf(options.typeOptions, initial.base));
        const name = createElement(document, "input", "field-input");
        name.setAttribute(MODAL_INPUT_HOOK, "");
        name.value = options.keyName?.initial ?? "";
        const select = typeSelect(document, options.typeOptions, selectedIndex);
        const detail = createElement(document, "input", "field-input");
        detail.setAttribute("list", ENUM_NAMES_LIST_ID);
        detail.value = initial === undefined ? "" : detailOf(initial.base);
        const suggestions = createElement(document, "datalist");
        suggestions.id = ENUM_NAMES_LIST_ID;
        suggestions.append(...options.enumNameSuggestions.map(each => new Option(each)));
        const nullable = checkbox(document, "Nullable (?)", initial?.nullable);
        const list = checkbox(document, "List", initial?.list);
        const problem = createElement(document, "p", "editor-modal-problem");
        problem.hidden = true;
        const option = (): SchemaTypeOption => options.typeOptions[Number(select.value)];
        const syncDetail = (): void => {
            detailRow.hidden = !needsDetail(option());
            detail.placeholder = option().base.kind === "enum" ? ENUM_MEMBERS_PLACEHOLDER : ENGINE_ENUM_PLACEHOLDER;
        };
        const submit = (): void => {
            const choice = choiceOfForm({option: option(), detail: detail.value, nullable: nullable.input.checked, list: list.input.checked});
            const reason = options.keyName?.problem(name.value.trim()) ?? options.problem(choice);
            problem.textContent = reason ?? "";
            problem.hidden = reason === undefined;
            if (reason === undefined) finish({key: name.value.trim(), choice});
        };
        const detailRow = labelled(document, "Members or name", detail);
        select.addEventListener("change", syncDetail);
        for (const input of [name, detail]) input.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
        });
        const rows = [labelled(document, "Type", select), detailRow, suggestions, nullable.row, list.row, problem];
        if (options.keyName !== undefined) rows.unshift(labelled(document, "Key name", name));
        for (const row of rows) modal.dialog.insertBefore(row, modal.buttons);
        modal.buttons.append(
            modalActionButton(createButton(document, {className: "", text: CANCEL_TEXT, title: CANCEL_TEXT, onClick: () => finish(undefined)}), "cancel"),
            modalActionButton(createButton(document, {className: "primary", text: options.confirmText, title: options.confirmText, onClick: submit}), "confirm"),
        );
        syncDetail();
        (options.keyName === undefined ? select : name).focus();
    });
}
