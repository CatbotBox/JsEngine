import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {BlueprintPaletteEntry} from "../../project/blueprintReportApi";
import {SET_SETTING_LABEL} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {nodeIdOf, nodesOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withNodeValue} from "./blueprintNodeEdits";
import {BLUEPRINT_REFERENCE_SETTINGS, QUERY_NODE_TYPES} from "./blueprintReferenceSettings";

export interface BlueprintFlagSetting {
    readonly type: string;
    readonly setting: string;
}

export const INCLUDE_DISABLED_SETTING = "includeDisabled";
export const ADD_FILTER_COMPONENT_LABEL = "Add Filter Component";
export const REMOVE_FILTER_COMPONENT_LABEL = "Remove Filter Component";
export const BLUEPRINT_FLAG_SETTINGS: readonly BlueprintFlagSetting[] = QUERY_NODE_TYPES.map(type => ({type, setting: INCLUDE_DISABLED_SETTING}));

const NO_NAMES: readonly string[] = [];
const FIRST_INDEX = 0;

export function listSettingsOf(type: string): readonly string[] {
    return BLUEPRINT_REFERENCE_SETTINGS.filter(reference => reference.type === type && reference.kind === "components").map(reference => reference.setting);
}

export function flagSettingsOf(type: string): readonly string[] {
    return BLUEPRINT_FLAG_SETTINGS.filter(flag => flag.type === type).map(flag => flag.setting);
}

export function nodeNamesListedIn(values: SceneJsonObject, setting: string): readonly string[] {
    const value = values[setting];
    return Array.isArray(value) ? value.filter((name): name is string => typeof name === "string") : NO_NAMES;
}

export function listChoicesOf(palette: readonly BlueprintPaletteEntry[], type: string, values: SceneJsonObject): readonly string[] {
    const settings = listSettingsOf(type), listed = new Set(settings.flatMap(setting => nodeNamesListedIn(values, setting)));
    const offered = palette.filter(entry => entry.type === type).flatMap(entry => settings.flatMap(setting => nodeNamesListedIn(entry.values, setting)));
    return [...new Set(offered)].filter(name => !listed.has(name));
}

function namesIn(state: BlueprintState, nodeId: string, setting: string): readonly string[] | undefined {
    const node = nodesOf(state).find(each => nodeIdOf(each) === nodeId);
    return node === undefined ? undefined : nodeNamesListedIn(nodeValuesOf(node), setting);
}

export function withNodeNameListed(state: BlueprintState, nodeId: string, setting: string, name: string): BlueprintState {
    const names = namesIn(state, nodeId, setting);
    return names === undefined || names.includes(name) ? state : withNodeValue(state, nodeId, setting, [...names, name]);
}

export function withoutNodeListedName(state: BlueprintState, nodeId: string, setting: string, index: number): BlueprintState {
    const names = namesIn(state, nodeId, setting) ?? NO_NAMES;
    if (index < FIRST_INDEX || index >= names.length) return state;
    return withNodeValue(state, nodeId, setting, names.filter((_, at) => at !== index));
}

export function addNodeListedName(editor: BlueprintGraphEditing, nodeId: string, setting: string, name: string): boolean {
    return editor.apply(ADD_FILTER_COMPONENT_LABEL, state => withNodeNameListed(state, nodeId, setting, name));
}

export function removeNodeListedName(editor: BlueprintGraphEditing, nodeId: string, setting: string, index: number): boolean {
    return editor.apply(REMOVE_FILTER_COMPONENT_LABEL, state => withoutNodeListedName(state, nodeId, setting, index));
}

export function setNodeFlag(editor: BlueprintGraphEditing, nodeId: string, setting: string, on: boolean): boolean {
    return editor.apply(SET_SETTING_LABEL, state => withNodeValue(state, nodeId, setting, on));
}
