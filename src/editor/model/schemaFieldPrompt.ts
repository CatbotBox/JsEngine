import {choiceOfForm, enumMembersOf} from "./schemaAuthoring";
import type {SchemaTypeForm} from "./schemaAuthoring";
import type {SchemaTypeChoice} from "./schemaTypeChoices";
import {optionIndexOf} from "./schemaTypeOptions";
import type {SchemaTypeOption} from "./schemaTypeOptions";

export interface SchemaFieldNameOptions {
    readonly initial: string;

    problem(key: string): string | undefined;
}

export interface SchemaFieldOptions {
    readonly title: string;
    readonly confirmText: string;
    readonly fieldName?: SchemaFieldNameOptions;
    readonly typeOptions: readonly SchemaTypeOption[];
    readonly initialChoice?: SchemaTypeChoice;

    problem(choice: SchemaTypeChoice): string | undefined;
}

export interface SchemaFieldAnswer {
    readonly key: string;
    readonly choice: SchemaTypeChoice;
}

export interface SchemaFieldForm extends SchemaTypeForm {
    readonly fieldName: string;
}

export type SchemaFieldFormResult =
    | {readonly kind: "chosen", readonly answer: SchemaFieldAnswer}
    | {readonly kind: "problem", readonly problem: string};

export const SCHEMA_FIELD_NAME_LABEL = "Field name";
export const SCHEMA_TYPE_LABEL = "Type";
export const SCHEMA_MEMBERS_LABEL = "Members";
export const SCHEMA_MEMBERS_PLACEHOLDER = "a|b|c or Name=value|...";
export const SCHEMA_NULLABLE_LABEL = "Nullable (?)";
export const SCHEMA_LIST_LABEL = "List";

const FIRST_OPTION_INDEX = 0;
const NO_FIELD_NAME = "";
const NO_MEMBERS = "";
const NOT_SET = false;

function schemaFieldInitialOptionIndex(options: SchemaFieldOptions): number {
    const initial = options.initialChoice;
    return initial === undefined ? FIRST_OPTION_INDEX : Math.max(FIRST_OPTION_INDEX, optionIndexOf(options.typeOptions, initial.base));
}

export function initialSchemaFieldForm(options: SchemaFieldOptions): SchemaFieldForm {
    const initial = options.initialChoice;
    return {
        fieldName: options.fieldName?.initial ?? NO_FIELD_NAME,
        option: options.typeOptions[schemaFieldInitialOptionIndex(options)],
        members: initial === undefined ? NO_MEMBERS : enumMembersOf(initial.base),
        nullable: initial?.nullable ?? NOT_SET,
        list: initial?.list ?? NOT_SET,
    };
}

export function schemaFieldFormResultOf(options: SchemaFieldOptions, form: SchemaFieldForm): SchemaFieldFormResult {
    const key = form.fieldName.trim(), choice = choiceOfForm(form);
    const problem = options.fieldName?.problem(key) ?? options.problem(choice);
    return problem === undefined ? {kind: "chosen", answer: {key, choice}} : {kind: "problem", problem};
}
