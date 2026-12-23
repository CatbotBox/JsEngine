import {choiceOfForm, enumMembersOf} from "./schemaAuthoring";
import type {SchemaTypeForm} from "./schemaAuthoring";
import type {SchemaTypeChoice} from "./schemaTypeChoices";
import {optionIndexOf} from "./schemaTypeOptions";
import type {SchemaTypeOption} from "./schemaTypeOptions";

export interface SchemaKeyNameOptions {
    readonly initial: string;

    problem(key: string): string | undefined;
}

export interface SchemaKeyOptions {
    readonly title: string;
    readonly confirmText: string;
    readonly keyName?: SchemaKeyNameOptions;
    readonly typeOptions: readonly SchemaTypeOption[];
    readonly initialChoice?: SchemaTypeChoice;

    problem(choice: SchemaTypeChoice): string | undefined;
}

export interface SchemaKeyAnswer {
    readonly key: string;
    readonly choice: SchemaTypeChoice;
}

export interface SchemaKeyForm extends SchemaTypeForm {
    readonly keyName: string;
}

export type SchemaKeyFormResult =
    | {readonly kind: "chosen", readonly answer: SchemaKeyAnswer}
    | {readonly kind: "problem", readonly problem: string};

export const SCHEMA_KEY_NAME_LABEL = "Key name";
export const SCHEMA_TYPE_LABEL = "Type";
export const SCHEMA_MEMBERS_LABEL = "Members";
export const SCHEMA_MEMBERS_PLACEHOLDER = "a|b|c or Name=value|...";
export const SCHEMA_NULLABLE_LABEL = "Nullable (?)";
export const SCHEMA_LIST_LABEL = "List";

const FIRST_OPTION_INDEX = 0;
const NO_KEY_NAME = "";
const NO_MEMBERS = "";
const NOT_SET = false;

export function schemaKeyInitialOptionIndex(options: SchemaKeyOptions): number {
    const initial = options.initialChoice;
    return initial === undefined ? FIRST_OPTION_INDEX : Math.max(FIRST_OPTION_INDEX, optionIndexOf(options.typeOptions, initial.base));
}

export function initialSchemaKeyForm(options: SchemaKeyOptions): SchemaKeyForm {
    const initial = options.initialChoice;
    return {
        keyName: options.keyName?.initial ?? NO_KEY_NAME,
        option: options.typeOptions[schemaKeyInitialOptionIndex(options)],
        members: initial === undefined ? NO_MEMBERS : enumMembersOf(initial.base),
        nullable: initial?.nullable ?? NOT_SET,
        list: initial?.list ?? NOT_SET,
    };
}

export function schemaKeyFormResultOf(options: SchemaKeyOptions, form: SchemaKeyForm): SchemaKeyFormResult {
    const key = form.keyName.trim(), choice = choiceOfForm(form);
    const problem = options.keyName?.problem(key) ?? options.problem(choice);
    return problem === undefined ? {kind: "chosen", answer: {key, choice}} : {kind: "problem", problem};
}
