import type {SchemaTypeOption} from "../model/schemaTypeOptions";
import {SCHEMA_TYPE_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";

export interface LabelledCheckbox {
    readonly row: HTMLLabelElement;
    readonly input: HTMLInputElement;
}

export function labelled(document: Document, text: string, control: HTMLElement): HTMLLabelElement {
    const label = createElement(document, "label", "editor-modal-field");
    label.append(createElement(document, "span", "", text), control);
    return label;
}

export function checkbox(document: Document, text: string, checked: boolean | undefined): LabelledCheckbox {
    const input = createElement(document, "input");
    input.type = "checkbox";
    input.checked = checked === true;
    const row = createElement(document, "label", "editor-modal-name");
    row.append(input, createElement(document, "span", "", text));
    return {row, input};
}

export function typeSelect(document: Document, options: readonly SchemaTypeOption[], selectedIndex: number): HTMLSelectElement {
    const select = createElement(document, "select", "field-input");
    select.setAttribute(SCHEMA_TYPE_HOOK, "");
    const groups = new Map<string, HTMLOptGroupElement>();
    options.forEach((option, index) => {
        let group = groups.get(option.group);
        if (group === undefined) {
            group = createElement(document, "optgroup");
            group.label = option.group;
            groups.set(option.group, group);
            select.append(group);
        }
        group.append(new Option(option.label, String(index), index === selectedIndex, index === selectedIndex));
    });
    return select;
}
