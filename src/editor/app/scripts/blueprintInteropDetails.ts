import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {CUSTOM_EVENT_TYPE, decodedParametersIn, EVENT_SETTING, eventNameProblem, eventParameterList, FUNCTION_CALL_TYPE, FUNCTION_SETTING, functionNamesOf, openCalledFunction, PARAMETERS_SETTING, renameEvent} from "../../model/blueprints";
import type {BlueprintNode} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {detailsButton} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildParameters} from "./blueprintParameterDetails";

export const EVENT_PARAMETERS_HEADING = "Parameters";
export const ADD_EVENT_PARAMETER_TEXT = "Add Parameter";
export const OPEN_FUNCTION_PREFIX = "Open ";
export const OPEN_FUNCTION_BUTTON = "openFunction";

const EVENT_NAME_FIELD: EditorFieldDescription = {key: EVENT_SETTING, kind: "string", nullable: false};
const EDITED_SETTINGS: Readonly<Record<string, readonly string[]>> = {[CUSTOM_EVENT_TYPE]: [EVENT_SETTING, PARAMETERS_SETTING]};
const NO_SETTINGS: readonly string[] = [];
const NO_EVENT_NAME = "";
const NO_KEY = "";

export function editedSettingsOf(node: BlueprintNode): readonly string[] {
    return EDITED_SETTINGS[node.type] ?? NO_SETTINGS;
}

export function blueprintEventTypeName(nodeId: string): string {
    return `blueprint.event.${nodeId}`;
}

function eventCommit(build: BlueprintDetailsBuild, nodeId: string, currentName: () => string): FieldValueCommit {
    const editor = build.canvas.editor;
    return async (_before, after) => {
        const value = after[0], state = editor.fileState, name = currentName();
        if (state === undefined || typeof value !== "string" || value === name) return undefined;
        const problem = eventNameProblem(state, value, name);
        if (problem !== undefined) build.workspace.notice("warn", problem);
        return problem === undefined && renameEvent(editor, nodeId, value) ? [value] : undefined;
    };
}

function eventNameOf(node: BlueprintNode | undefined): string {
    const name = node?.values[EVENT_SETTING];
    return typeof name === "string" ? name : NO_EVENT_NAME;
}

export function interopDetailsKey(node: BlueprintNode): string {
    if (node.type === CUSTOM_EVENT_TYPE) return String(decodedParametersIn(node.values[PARAMETERS_SETTING]).length);
    const called = node.type === FUNCTION_CALL_TYPE ? node.values[FUNCTION_SETTING] : undefined;
    return typeof called === "string" ? called : NO_KEY;
}

function buildCustomEvent(build: BlueprintDetailsBuild, root: Entity, node: BlueprintNode): Entity[] {
    const editor = build.canvas.editor, typeName = blueprintEventTypeName(node.id);
    const currentName = (): string => eventNameOf(editor.document?.nodes.find(each => each.id === node.id));
    const rows = build.builder.rows(root, typeName, {typeName, fields: [EVENT_NAME_FIELD], valuesOf: () => [eventNameOf(node)], commitOf: () => eventCommit(build, node.id, currentName)});
    build.refreshers.push(() => build.form.show(typeName, EVENT_SETTING, [currentName()]));
    const parameters = decodedParametersIn(node.values[PARAMETERS_SETTING]);
    const section = {name: `${typeName}.parameters`, heading: EVENT_PARAMETERS_HEADING, addText: ADD_EVENT_PARAMETER_TEXT, parameters, listOf: () => eventParameterList(node.id)};
    return [...rows, ...buildParameters(build, root, section)];
}

function buildCall(build: BlueprintDetailsBuild, root: Entity, node: BlueprintNode): Entity[] {
    const editor = build.canvas.editor, called = node.values[FUNCTION_SETTING], state = editor.fileState;
    if (typeof called !== "string" || state === undefined || !functionNamesOf(state).includes(called)) return [];
    return [detailsButton(build, root, OPEN_FUNCTION_BUTTON, OPEN_FUNCTION_PREFIX + called, () => openCalledFunction(editor, node.id))];
}

export function buildInteropDetails(build: BlueprintDetailsBuild, root: Entity, node: BlueprintNode): Entity[] {
    if (node.type === CUSTOM_EVENT_TYPE) return buildCustomEvent(build, root, node);
    return node.type === FUNCTION_CALL_TYPE ? buildCall(build, root, node) : [];
}
