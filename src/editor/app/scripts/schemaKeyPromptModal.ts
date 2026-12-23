import type {Component, Entity, World} from "@jsengine/engine/core";
import {pickerItem, UiPicker, UiTextField, UiToggle} from "@jsengine/engine/ui";
import {initialSchemaKeyForm, SCHEMA_KEY_NAME_LABEL, SCHEMA_LIST_LABEL, SCHEMA_MEMBERS_LABEL, SCHEMA_MEMBERS_PLACEHOLDER, SCHEMA_NULLABLE_LABEL, SCHEMA_TYPE_LABEL} from "../../model/schemaKeyPrompt";
import type {SchemaKeyOptions} from "../../model/schemaKeyPrompt";
import {chevronParts} from "./chevron";
import {buttonParts, DIALOG_BUTTON_GAP, DialogTree, NO_TEXT, primaryButtonParts, rowLayout, textOf} from "./dialogTree";
import {fieldButton, plainButton} from "./inspectorDrawer";
import {CANCEL_TEXT} from "./textPromptModal";

export interface SchemaKeyPromptModal {
    readonly modal: Entity;
    readonly keyNameOrNone: Entity | undefined;
    readonly type: Entity;
    readonly members: Entity;
    readonly membersRow: Entity;
    readonly nullable: Entity;
    readonly list: Entity;
    readonly problem: Entity;
    readonly confirm: Entity;
    readonly cancel: Entity;
}

const PROMPT_NAME = "schemaKeyPrompt";
const FIELD_WIDTHS = {label: 8, control: 40};
const FLAG_GAP = 2;
const TYPE_PLACEHOLDER = "Search types";
const SELECTS_ON_FOCUS = true;

function toggleParts(text: string, on: boolean): Component[] {
    return [Object.assign(new UiToggle(), {on}), plainButton(), textOf(text)];
}

export function spawnSchemaKeyPromptModal(world: World, options: SchemaKeyOptions): SchemaKeyPromptModal {
    const tree = new DialogTree(world, PROMPT_NAME, options.title);
    const form = initialSchemaKeyForm(options);
    const nameField = Object.assign(new UiTextField(), {text: form.keyName, selectOnFocus: SELECTS_ON_FOCUS});
    const keyNameOrNone = options.keyName === undefined ? undefined : tree.field(tree.dialog, "keyName", SCHEMA_KEY_NAME_LABEL, FIELD_WIDTHS, [nameField]);
    const typeItems = options.typeOptions.map(option => pickerItem(option.label, option.group));
    const type = tree.field(tree.dialog, "type", SCHEMA_TYPE_LABEL, FIELD_WIDTHS, [Object.assign(new UiPicker(), {placeholder: TYPE_PLACEHOLDER, items: typeItems}), fieldButton(world), textOf(form.option.label)]);
    const chevronColor = tree.look.chevronColorOrNone;
    if (chevronColor !== undefined) tree.add(type, "typeChevron", chevronParts(chevronColor));
    const members = tree.field(tree.dialog, "members", SCHEMA_MEMBERS_LABEL, FIELD_WIDTHS, [Object.assign(new UiTextField(), {text: form.members, placeholder: SCHEMA_MEMBERS_PLACEHOLDER})]);
    const flags = tree.add(tree.dialog, "flags", [rowLayout(FLAG_GAP)]);
    const nullable = tree.add(flags, "nullable", toggleParts(SCHEMA_NULLABLE_LABEL, form.nullable));
    const list = tree.add(flags, "list", toggleParts(SCHEMA_LIST_LABEL, form.list));
    const problem = tree.add(tree.dialog, "problem", [textOf(NO_TEXT, tree.look.problem)]);
    const buttons = tree.add(tree.dialog, "buttons", [rowLayout(DIALOG_BUTTON_GAP, "end")]);
    const cancel = tree.add(buttons, "cancel", buttonParts(CANCEL_TEXT));
    const confirm = tree.add(buttons, "confirm", primaryButtonParts(options.confirmText, tree.look));
    tree.finish();
    return {modal: tree.modal, keyNameOrNone, type, members, membersRow: tree.parentOf(members), nullable, list, problem, confirm, cancel};
}
