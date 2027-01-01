import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {addFunction, addVariable, BLUEPRINT_VALUE_TYPES, removeFunction, removeVariable, variableNameProblem} from "../../model/blueprints";
import type {BlueprintDocument, BlueprintEditor, BlueprintFunction, BlueprintValueType, BlueprintVariable} from "../../model/blueprints";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildButtonRow, buildListItem, buildListItems, buildSection, detailsRows} from "./blueprintDetailsSections";
import type {DetailsListItem} from "./blueprintDetailsSections";
import {buildGraphSettings, GRAPH_HEADING, GRAPH_SECTION_KEY} from "./blueprintGraphSettingDetails";
import {literalFieldOf, shownLiteralOf} from "./blueprintLiteralFields";
import {buildNameLists} from "./blueprintNameListDetails";
import {VARIABLE_DEFAULT_KEY, VARIABLE_NAME_KEY, VARIABLE_TYPE_KEY, variableAt, variableCommit} from "./blueprintVariableCommits";

export const VARIABLES_SECTION_KEY = "variables";
export const BLUEPRINT_VARIABLES_HEADING = "Variables";
export const NO_VARIABLES_TEXT = "No variables yet. Use Add to create one.";
export const RESOURCES_SECTION_KEY = "resources";
export const BLUEPRINT_RESOURCES_HEADING = "Resources";
export const NEW_RESOURCE_TEXT = "New resource…";
export const NEW_RESOURCE_BUTTON_NAME = "blueprint.resources.new";
export const FUNCTIONS_SECTION_KEY = "functions";
export const BLUEPRINT_FUNCTIONS_HEADING = "Functions";
export const NO_FUNCTIONS_TEXT = "No functions yet. Use Add to create one.";

const NEW_VARIABLE_PREFIX = "variable";
const NEW_VARIABLE_TYPE: BlueprintValueType = "number";
const FIRST_NEW_VARIABLE = 1;
const NAME_FIELD: EditorFieldDescription = {key: VARIABLE_NAME_KEY, kind: "string", nullable: false};
const TYPE_FIELD: EditorFieldDescription = {key: VARIABLE_TYPE_KEY, kind: "enum", enumNames: BLUEPRINT_VALUE_TYPES};
const NO_FUNCTIONS: readonly BlueprintFunction[] = [];
const NO_ITEMS: readonly DetailsListItem[] = [];

export function variableTypeName(index: number): string {
    return `blueprint.variable.${index}`;
}

export function functionItemName(index: number): string {
    return `blueprint.functions.${index}`;
}

export function graphDetailsKey(document: BlueprintDocument, functions: readonly BlueprintFunction[]): string {
    const {after, before, predicted} = document.settings;
    return JSON.stringify([document.component.requires, after, before, predicted, document.variables.map(variable => variable.type), functions.length]);
}

export function freshVariableName(editor: BlueprintEditor): string | undefined {
    const state = editor.state;
    if (state === undefined) return undefined;
    for (let number = FIRST_NEW_VARIABLE; ; number++) {
        const name = NEW_VARIABLE_PREFIX + number;
        if (variableNameProblem(state, name) === undefined) return name;
    }
}

function buildVariable(build: BlueprintDetailsBuild, parent: Entity, variable: BlueprintVariable, index: number): Entity[] {
    const editor = build.canvas.editor, typeName = variableTypeName(index);
    const defaultField = literalFieldOf(VARIABLE_DEFAULT_KEY, variable.type);
    const currentDefault = () => shownLiteralOf(variable.type, variableAt(editor, index)?.default ?? variable.default);
    const item = buildListItem(build, parent, {
        name: `${typeName}.item`,
        text: variable.name,
        currentText: () => variableAt(editor, index)?.name,
        remove: () => {
            const current = variableAt(editor, index);
            if (current !== undefined) removeVariable(editor, current.name);
        },
    });
    const rows = detailsRows(build, parent, typeName, {
        typeName,
        fields: defaultField === undefined ? [NAME_FIELD, TYPE_FIELD] : [NAME_FIELD, TYPE_FIELD, defaultField],
        valuesOf: key => [key === VARIABLE_NAME_KEY ? variable.name : key === VARIABLE_TYPE_KEY ? variable.type : currentDefault()],
        commitOf: field => variableCommit(build, index, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
    });
    build.refreshers.push(() => build.form.show(typeName, VARIABLE_NAME_KEY, [variableAt(editor, index)?.name ?? variable.name]));
    if (defaultField !== undefined) build.refreshers.push(() => build.form.show(typeName, VARIABLE_DEFAULT_KEY, [currentDefault()]));
    return [item, ...rows];
}

function functionNameAt(editor: BlueprintEditor, index: number): string | undefined {
    return editor.fileDocument?.functions[index]?.name;
}

function functionItemsOf(editor: BlueprintEditor): readonly DetailsListItem[] {
    return (editor.fileDocument?.functions ?? NO_FUNCTIONS).map((graphFunction, index) => ({
        name: functionItemName(index),
        text: graphFunction.name,
        currentText: () => functionNameAt(editor, index),
        remove: () => {
            const name = functionNameAt(editor, index);
            if (name !== undefined) removeFunction(editor, name);
        },
    }));
}

export function buildGraphDetails(build: BlueprintDetailsBuild, root: Entity, document: BlueprintDocument): Entity[] {
    const editor = build.canvas.editor;
    const graph = buildSection(build, root, {key: GRAPH_SECTION_KEY, heading: GRAPH_HEADING, addOrNone: undefined}, content => buildGraphSettings(build, content, document));
    const addNewVariable = (): void => {
        const name = freshVariableName(editor);
        if (name !== undefined) addVariable(editor, name, NEW_VARIABLE_TYPE);
    };
    const variables = buildSection(build, root, {key: VARIABLES_SECTION_KEY, heading: BLUEPRINT_VARIABLES_HEADING, addOrNone: {kind: "action", run: addNewVariable}}, content => document.variables.length === 0
        ? buildListItems(build, content, VARIABLES_SECTION_KEY, NO_ITEMS, NO_VARIABLES_TEXT)
        : document.variables.flatMap((variable, index) => buildVariable(build, content, variable, index)));
    const functions = buildSection(build, root, {key: FUNCTIONS_SECTION_KEY, heading: BLUEPRINT_FUNCTIONS_HEADING, addOrNone: {kind: "action", run: () => void addFunction(editor)}},
        content => buildListItems(build, content, FUNCTIONS_SECTION_KEY, functionItemsOf(editor), NO_FUNCTIONS_TEXT));
    const resources = buildSection(build, root, {key: RESOURCES_SECTION_KEY, heading: BLUEPRINT_RESOURCES_HEADING, addOrNone: undefined},
        content => [buildButtonRow(build, content, NEW_RESOURCE_BUTTON_NAME, NEW_RESOURCE_TEXT, () => void build.workspace.askAndCreateResource())]);
    return [graph, ...buildNameLists(build, root, document), variables, resources, functions];
}
