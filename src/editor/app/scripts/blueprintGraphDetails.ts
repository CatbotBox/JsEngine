import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {
    addVariable, BLUEPRINT_VALUE_TYPES, isBlueprintValue, isBlueprintValueType, removeVariable, renameVariable, retypeVariable, setVariableDefault, variableNameProblem,
} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor, BlueprintValueType, BlueprintVariable} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {detailsButton, detailsLine, detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {literalFieldOf, shownLiteralOf, storedLiteralOf} from "./blueprintLiteralFields";

export const BLUEPRINT_VARIABLES_HEADING = "Variables";
export const ADD_VARIABLE_TEXT = "Add Variable";
export const REMOVE_VARIABLE_TEXT = "Remove";
export const NO_VARIABLES_TEXT = "No variables";
export const VARIABLE_NAME_KEY = "name";
export const VARIABLE_TYPE_KEY = "type";
export const VARIABLE_DEFAULT_KEY = "default";

const NEW_VARIABLE_PREFIX = "variable";
const NEW_VARIABLE_TYPE: BlueprintValueType = "number";
const FIRST_NEW_VARIABLE = 1;
const LIST_SEPARATOR = ", ";
const NOTHING_LISTED = "none";
const YES = "yes";
const NO = "no";
const PREDICTED_SUFFIX = ", predicted";
const NOTHING_ADDED = "";
const NAME_FIELD: EditorFieldDescription = {key: VARIABLE_NAME_KEY, kind: "string", nullable: false};
const TYPE_FIELD: EditorFieldDescription = {key: VARIABLE_TYPE_KEY, kind: "enum", enumNames: BLUEPRINT_VALUE_TYPES};

export function graphDetailsKey(document: BlueprintDocument): string {
    return JSON.stringify([document.component, document.settings, document.variables.map(variable => [variable.name, variable.type])]);
}

export function freshVariableName(editor: BlueprintEditor): string | undefined {
    const state = editor.state;
    if (state === undefined) return undefined;
    for (let number = FIRST_NEW_VARIABLE; ; number++) {
        const name = NEW_VARIABLE_PREFIX + number;
        if (variableNameProblem(state, name) === undefined) return name;
    }
}

function listed(items: readonly string[]): string {
    return items.length === 0 ? NOTHING_LISTED : items.join(LIST_SEPARATOR);
}

function variableCommit(build: BlueprintDetailsBuild, variable: BlueprintVariable, key: string): FieldValueCommit {
    const editor = build.canvas.editor, name = variable.name;
    return async (_before, after, coalesceKey) => {
        const value = after[0];
        if (key === VARIABLE_TYPE_KEY) return typeof value === "string" && isBlueprintValueType(value) && retypeVariable(editor, name, value) ? [value] : undefined;
        if (key === VARIABLE_DEFAULT_KEY) {
            const stored = storedLiteralOf(variable.type, value);
            return stored !== undefined && isBlueprintValue(variable.type, stored) && setVariableDefault(editor, name, stored, coalesceKey) ? [shownLiteralOf(variable.type, stored)] : undefined;
        }
        if (typeof value !== "string" || value === name) return undefined;
        const problem = editor.state === undefined ? undefined : variableNameProblem(editor.state, value, name);
        if (problem !== undefined) build.workspace.notice("warn", problem);
        return problem === undefined && renameVariable(editor, name, value) ? [value] : undefined;
    };
}

function buildVariable(build: BlueprintDetailsBuild, root: Entity, variable: BlueprintVariable, index: number): Entity[] {
    const editor = build.canvas.editor, typeName = `blueprint.variable.${index}`;
    const defaultField = literalFieldOf(VARIABLE_DEFAULT_KEY, variable.type);
    const currentDefault = () => shownLiteralOf(variable.type, editor.document?.variables.find(candidate => candidate.name === variable.name)?.default ?? variable.default);
    const rows = build.builder.rows(root, typeName, {
        typeName,
        fields: defaultField === undefined ? [NAME_FIELD, TYPE_FIELD] : [NAME_FIELD, TYPE_FIELD, defaultField],
        valuesOf: key => [key === VARIABLE_NAME_KEY ? variable.name : key === VARIABLE_TYPE_KEY ? variable.type : currentDefault()],
        commitOf: field => variableCommit(build, variable, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
    });
    if (defaultField !== undefined) build.refreshers.push(() => build.form.show(typeName, VARIABLE_DEFAULT_KEY, [currentDefault()]));
    return [...rows, detailsButton(build, root, `${typeName}.remove`, REMOVE_VARIABLE_TEXT, () => void removeVariable(editor, variable.name))];
}

export function buildGraphDetails(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const {look, canvas} = build, editor = canvas.editor, {component, settings} = document;
    const parts = [
        detailsLine(build, root, "component", component.name),
        detailsLine(build, root, "category", component.category, look.note),
        detailsText(build, root, "requires", `Requires: ${listed(component.requires)}`, look.note),
        detailsText(build, root, "includeDisabled", `Includes disabled entities: ${component.includeDisabled ? YES : NO}`, look.note),
        detailsText(build, root, "roles", `Runs on: ${settings.roles}${settings.predicted ? PREDICTED_SUFFIX : NOTHING_ADDED}`, look.note),
        detailsText(build, root, "order", `After: ${listed(settings.after)}; before: ${listed(settings.before)}`, look.note),
        detailsLine(build, root, "variablesHeading", BLUEPRINT_VARIABLES_HEADING, look.note),
    ];
    if (document.variables.length === 0) parts.push(detailsText(build, root, "noVariables", NO_VARIABLES_TEXT, look.note));
    document.variables.forEach((variable, index) => parts.push(...buildVariable(build, root, variable, index)));
    parts.push(detailsButton(build, root, "addVariable", ADD_VARIABLE_TEXT, () => {
        const name = freshVariableName(editor);
        if (name !== undefined) addVariable(editor, name, NEW_VARIABLE_TYPE);
    }));
    return parts;
}
