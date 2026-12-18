import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {addFunction, addVariable, BLUEPRINT_VALUE_TYPES, removeVariable, variableNameProblem} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor, BlueprintValueType, BlueprintVariable} from "../../model/blueprints";
import {detailsButton, detailsLine, detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildGraphSettings} from "./blueprintGraphSettingDetails";
import {literalFieldOf, shownLiteralOf} from "./blueprintLiteralFields";
import {VARIABLE_DEFAULT_KEY, VARIABLE_NAME_KEY, VARIABLE_TYPE_KEY, variableAt, variableCommit} from "./blueprintVariableCommits";

export const BLUEPRINT_VARIABLES_HEADING = "Variables";
export const ADD_VARIABLE_TEXT = "Add Variable";
export const REMOVE_VARIABLE_TEXT = "Remove";
export const NO_VARIABLES_TEXT = "No variables";
export const BLUEPRINT_FUNCTIONS_HEADING = "Functions";
export const ADD_FUNCTION_TEXT = "Add Function";

const NEW_VARIABLE_PREFIX = "variable";
const NEW_VARIABLE_TYPE: BlueprintValueType = "number";
const FIRST_NEW_VARIABLE = 1;
const NAME_FIELD: EditorFieldDescription = {key: VARIABLE_NAME_KEY, kind: "string", nullable: false};
const TYPE_FIELD: EditorFieldDescription = {key: VARIABLE_TYPE_KEY, kind: "enum", enumNames: BLUEPRINT_VALUE_TYPES};

export function graphDetailsKey(document: BlueprintDocument): string {
    const {after, before, predicted} = document.settings;
    return JSON.stringify([document.component.requires, after, before, predicted, document.variables.map(variable => variable.type)]);
}

export function freshVariableName(editor: BlueprintEditor): string | undefined {
    const state = editor.state;
    if (state === undefined) return undefined;
    for (let number = FIRST_NEW_VARIABLE; ; number++) {
        const name = NEW_VARIABLE_PREFIX + number;
        if (variableNameProblem(state, name) === undefined) return name;
    }
}

function buildVariable(build: BlueprintDetailsBuild, root: Entity, variable: BlueprintVariable, index: number): Entity[] {
    const editor = build.canvas.editor, typeName = `blueprint.variable.${index}`;
    const defaultField = literalFieldOf(VARIABLE_DEFAULT_KEY, variable.type);
    const currentDefault = () => shownLiteralOf(variable.type, variableAt(editor, index)?.default ?? variable.default);
    const rows = build.builder.rows(root, typeName, {
        typeName,
        fields: defaultField === undefined ? [NAME_FIELD, TYPE_FIELD] : [NAME_FIELD, TYPE_FIELD, defaultField],
        valuesOf: key => [key === VARIABLE_NAME_KEY ? variable.name : key === VARIABLE_TYPE_KEY ? variable.type : currentDefault()],
        commitOf: field => variableCommit(build, index, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
    });
    build.refreshers.push(() => build.form.show(typeName, VARIABLE_NAME_KEY, [variableAt(editor, index)?.name ?? variable.name]));
    if (defaultField !== undefined) build.refreshers.push(() => build.form.show(typeName, VARIABLE_DEFAULT_KEY, [currentDefault()]));
    const remove = (): void => {
        const current = variableAt(editor, index);
        if (current !== undefined) removeVariable(editor, current.name);
    };
    return [...rows, detailsButton(build, root, `${typeName}.remove`, REMOVE_VARIABLE_TEXT, remove)];
}

export function buildGraphDetails(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const {look, canvas} = build, editor = canvas.editor;
    const parts = [...buildGraphSettings(build, root, document), detailsLine(build, root, "variablesHeading", BLUEPRINT_VARIABLES_HEADING, look.note)];
    if (document.variables.length === 0) parts.push(detailsText(build, root, "noVariables", NO_VARIABLES_TEXT, look.note));
    document.variables.forEach((variable, index) => parts.push(...buildVariable(build, root, variable, index)));
    parts.push(detailsButton(build, root, "addVariable", ADD_VARIABLE_TEXT, () => {
        const name = freshVariableName(editor);
        if (name !== undefined) addVariable(editor, name, NEW_VARIABLE_TYPE);
    }));
    parts.push(detailsLine(build, root, "functionsHeading", BLUEPRINT_FUNCTIONS_HEADING, look.note));
    parts.push(detailsButton(build, root, "addFunction", ADD_FUNCTION_TEXT, () => addFunction(editor)));
    return parts;
}
