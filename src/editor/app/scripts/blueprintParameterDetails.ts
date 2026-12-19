import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {addParameter, BLUEPRINT_VALUE_TYPES, freshParameterName, isBlueprintValueType, parameterNameProblem, removeParameter, renameParameter, retypeParameter} from "../../model/blueprints";
import type {BlueprintParameter, BlueprintParameterList, BlueprintValueType} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildListItem, buildListItems, buildSection, detailsRows} from "./blueprintDetailsSections";
import type {DetailsListItem} from "./blueprintDetailsSections";

export interface BlueprintParameterSection {
    readonly key: string;
    readonly name: string;
    readonly heading: string;
    readonly emptyText: string;
    readonly parameters: readonly BlueprintParameter[];

    listOf(): BlueprintParameterList | undefined;
}

export const PARAMETER_NAME_KEY = "name";
export const PARAMETER_TYPE_KEY = "type";

const NEW_PARAMETER_TYPE: BlueprintValueType = "number";
const NAME_FIELD: EditorFieldDescription = {key: PARAMETER_NAME_KEY, kind: "string", nullable: false};
const TYPE_FIELD: EditorFieldDescription = {key: PARAMETER_TYPE_KEY, kind: "enum", enumNames: BLUEPRINT_VALUE_TYPES};
const NO_ITEMS: readonly DetailsListItem[] = [];

export function parameterItemName(section: BlueprintParameterSection, index: number): string {
    return `${section.name}.${index}.item`;
}

function currentAt(build: BlueprintDetailsBuild, section: BlueprintParameterSection, index: number): {readonly name: string, readonly type: string, readonly list: BlueprintParameterList} | undefined {
    const state = build.canvas.editor.fileState, list = section.listOf();
    const parameter = state === undefined || list === undefined ? undefined : list.parametersOf(state)[index];
    return parameter === undefined || list === undefined ? undefined : {name: String(parameter.name), type: String(parameter.type), list};
}

function parameterCommit(build: BlueprintDetailsBuild, section: BlueprintParameterSection, index: number, key: string): FieldValueCommit {
    const editor = build.canvas.editor;
    return async (_before, after) => {
        const value = after[0], state = editor.fileState, current = currentAt(build, section, index);
        if (state === undefined || current === undefined || typeof value !== "string") return undefined;
        if (key === PARAMETER_TYPE_KEY) return isBlueprintValueType(value) && retypeParameter(editor, current.list, current.name, value) ? [value] : undefined;
        if (value === current.name) return undefined;
        const problem = parameterNameProblem(state, current.list, value, current.name);
        if (problem !== undefined) build.workspace.notice("warn", problem);
        return problem === undefined && renameParameter(editor, current.list, current.name, value) ? [value] : undefined;
    };
}

function buildParameter(build: BlueprintDetailsBuild, root: Entity, section: BlueprintParameterSection, parameter: BlueprintParameter, index: number): Entity[] {
    const editor = build.canvas.editor, typeName = `${section.name}.${index}`;
    const item = buildListItem(build, root, {
        name: parameterItemName(section, index),
        text: parameter.name,
        currentText: () => currentAt(build, section, index)?.name,
        remove: () => {
            const current = currentAt(build, section, index);
            if (current !== undefined) removeParameter(editor, current.list, current.name);
        },
    });
    const rows = detailsRows(build, root, typeName, {
        typeName,
        fields: [NAME_FIELD, TYPE_FIELD],
        valuesOf: key => [key === PARAMETER_NAME_KEY ? parameter.name : parameter.type],
        commitOf: field => parameterCommit(build, section, index, field.key),
    });
    build.refreshers.push(() => {
        const current = currentAt(build, section, index);
        build.form.show(typeName, PARAMETER_NAME_KEY, [current?.name ?? parameter.name]);
        build.form.show(typeName, PARAMETER_TYPE_KEY, [current?.type ?? parameter.type]);
    });
    return [item, ...rows];
}

export function buildParameters(build: BlueprintDetailsBuild, root: Entity, section: BlueprintParameterSection): Entity {
    const editor = build.canvas.editor;
    const add = (): void => {
        const state = editor.fileState, list = section.listOf();
        if (state !== undefined && list !== undefined) addParameter(editor, list, freshParameterName(state, list), NEW_PARAMETER_TYPE);
    };
    return buildSection(build, root, {key: section.key, heading: section.heading, addOrNone: {kind: "action", run: add}}, content => section.parameters.length === 0
        ? buildListItems(build, content, section.name, NO_ITEMS, section.emptyText)
        : section.parameters.flatMap((parameter, index) => buildParameter(build, content, section, parameter, index)));
}
