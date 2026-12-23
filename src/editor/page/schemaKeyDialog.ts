import {takesMembers} from "../model/schemaAuthoring";
import {initialSchemaKeyForm, SCHEMA_KEY_NAME_LABEL, SCHEMA_LIST_LABEL, SCHEMA_MEMBERS_LABEL, SCHEMA_MEMBERS_PLACEHOLDER, SCHEMA_NULLABLE_LABEL, SCHEMA_TYPE_LABEL, schemaKeyFormResultOf, schemaKeyInitialOptionIndex} from "../model/schemaKeyPrompt";
import type {SchemaKeyAnswer, SchemaKeyOptions} from "../model/schemaKeyPrompt";
import type {SchemaTypeOption} from "../model/schemaTypeOptions";
import {MODAL_INPUT_HOOK} from "../project/editorUiHooks";
import {modalActionButton, openModal} from "./dialogs";
import {createButton, createElement} from "./dom";
import {checkbox, labelled, typeSelect} from "./schemaDialogControls";

const CANCEL_TEXT = "Cancel";

export function askForSchemaKey(document: Document, options: SchemaKeyOptions): Promise<SchemaKeyAnswer | undefined> {
    return new Promise(resolve => {
        const modal = openModal(document, options.title, "schemaKey", () => finish(undefined));
        const finish = (answer: SchemaKeyAnswer | undefined): void => {
            modal.close();
            resolve(answer);
        };
        const initial = initialSchemaKeyForm(options);
        const name = createElement(document, "input", "field-input");
        name.setAttribute(MODAL_INPUT_HOOK, "");
        name.value = initial.keyName;
        const select = typeSelect(document, options.typeOptions, schemaKeyInitialOptionIndex(options));
        const members = createElement(document, "input", "field-input");
        members.placeholder = SCHEMA_MEMBERS_PLACEHOLDER;
        members.value = initial.members;
        const nullable = checkbox(document, SCHEMA_NULLABLE_LABEL, initial.nullable);
        const list = checkbox(document, SCHEMA_LIST_LABEL, initial.list);
        const problem = createElement(document, "p", "editor-modal-problem");
        problem.hidden = true;
        const option = (): SchemaTypeOption => options.typeOptions[Number(select.value)];
        const syncMembers = (): void => {
            membersRow.hidden = !takesMembers(option());
        };
        const submit = (): void => {
            const result = schemaKeyFormResultOf(options, {keyName: name.value, option: option(), members: members.value, nullable: nullable.input.checked, list: list.input.checked});
            if (result.kind === "chosen") {
                finish(result.answer);
                return;
            }
            problem.textContent = result.problem;
            problem.hidden = false;
        };
        const membersRow = labelled(document, SCHEMA_MEMBERS_LABEL, members);
        select.addEventListener("change", syncMembers);
        for (const input of [name, members]) input.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            submit();
        });
        const rows = [labelled(document, SCHEMA_TYPE_LABEL, select), membersRow, nullable.row, list.row, problem];
        if (options.keyName !== undefined) rows.unshift(labelled(document, SCHEMA_KEY_NAME_LABEL, name));
        for (const row of rows) modal.dialog.insertBefore(row, modal.buttons);
        modal.buttons.append(
            modalActionButton(createButton(document, {className: "", text: CANCEL_TEXT, title: CANCEL_TEXT, onClick: () => finish(undefined)}), "cancel"),
            modalActionButton(createButton(document, {className: "primary", text: options.confirmText, title: options.confirmText, onClick: submit}), "confirm"),
        );
        syncMembers();
        (options.keyName === undefined ? select : name).focus();
    });
}
