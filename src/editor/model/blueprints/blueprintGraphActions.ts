import type {BlueprintLink} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintValue, BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {withConnection, withoutLink} from "./blueprintLinkEdits";
import type {BlueprintConnection} from "./blueprintLinkEdits";
import {withAddedNodes, withNodeValue} from "./blueprintNodeEdits";
import type {NewBlueprintNode} from "./blueprintNodeEdits";
import {nodeSelection} from "./blueprintSelection";
import {withoutVariable, withRenamedVariable, withRetypedVariable, withVariable, withVariableDefault} from "./blueprintVariableEdits";

export const ADD_NODES_LABEL = "Add Nodes";
export const CONNECT_LABEL = "Connect";
export const DISCONNECT_LABEL = "Disconnect";
export const SET_VALUE_LABEL = "Set Value";
export const SET_SETTING_LABEL = "Set Setting";
export const ADD_VARIABLE_LABEL = "Add Variable";
export const RENAME_VARIABLE_LABEL = "Rename Variable";
export const RETYPE_VARIABLE_LABEL = "Change Variable Type";
export const REMOVE_VARIABLE_LABEL = "Remove Variable";
export const SET_VARIABLE_DEFAULT_LABEL = "Set Variable Default";

const NOTHING_ADDED: readonly string[] = [];

export function addNodes(editor: BlueprintGraphEditing, nodes: readonly NewBlueprintNode[], label: string = ADD_NODES_LABEL, coalesceKeyOrUndefined?: string): readonly string[] {
    const state = editor.state;
    if (state === undefined || nodes.length === 0) return NOTHING_ADDED;
    const added = withAddedNodes(state, nodes);
    if (!editor.apply(label, () => added.state, coalesceKeyOrUndefined)) return NOTHING_ADDED;
    editor.select(nodeSelection(added.ids));
    return added.ids;
}

export function connect(editor: BlueprintGraphEditing, connection: BlueprintConnection, coalesceKeyOrUndefined?: string): boolean {
    return editor.apply(CONNECT_LABEL, state => withConnection(state, connection), coalesceKeyOrUndefined);
}

export function disconnect(editor: BlueprintGraphEditing, link: BlueprintLink, coalesceKeyOrUndefined?: string): boolean {
    return editor.apply(DISCONNECT_LABEL, state => withoutLink(state, link), coalesceKeyOrUndefined);
}

export function setLiteral(editor: BlueprintGraphEditing, nodeId: string, pin: string, valueOrUndefinedToClear: SceneJsonValue | undefined, coalesceKeyOrUndefined?: string): boolean {
    return editor.apply(SET_VALUE_LABEL, state => withNodeValue(state, nodeId, pin, valueOrUndefinedToClear), coalesceKeyOrUndefined);
}

export function setSetting(editor: BlueprintGraphEditing, nodeId: string, setting: string, value: SceneJsonValue): boolean {
    return editor.apply(SET_SETTING_LABEL, state => withNodeValue(state, nodeId, setting, value));
}

export function addVariable(editor: BlueprintGraphEditing, name: string, type: BlueprintValueType): boolean {
    return editor.apply(ADD_VARIABLE_LABEL, state => withVariable(state, name, type));
}

export function renameVariable(editor: BlueprintGraphEditing, from: string, to: string): boolean {
    return editor.apply(RENAME_VARIABLE_LABEL, state => withRenamedVariable(state, from, to));
}

export function retypeVariable(editor: BlueprintGraphEditing, name: string, type: BlueprintValueType): boolean {
    return editor.apply(RETYPE_VARIABLE_LABEL, state => withRetypedVariable(state, name, type));
}

export function removeVariable(editor: BlueprintGraphEditing, name: string): boolean {
    return editor.apply(REMOVE_VARIABLE_LABEL, state => withoutVariable(state, name));
}

export function setVariableDefault(editor: BlueprintGraphEditing, name: string, value: BlueprintValue, coalesceKeyOrUndefined?: string): boolean {
    return editor.apply(SET_VARIABLE_DEFAULT_LABEL, state => withVariableDefault(state, name, value), coalesceKeyOrUndefined);
}
