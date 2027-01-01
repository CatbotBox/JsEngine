import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {EVENT_SETTING, RAISE_EVENT_TYPE} from "./blueprintCustomEventEdits";
import {nodeTypeOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withNodesChanged} from "./blueprintPinEdits";

export type BlueprintReferenceKind = "field" | "component" | "components" | "raisedEvent";

export interface BlueprintReferenceSetting {
    readonly type: string;
    readonly setting: string;
    readonly kind: BlueprintReferenceKind;
}

export type BlueprintReferenceRename = (reference: BlueprintReferenceSetting, text: string) => string;

const FIELD_SETTING = "field";
const COMPONENT_SETTING = "component";
const FIELD_REFERENCE_TYPES: readonly string[] = ["field.get", "field.set", "field.add", "resource.get", "resource.set", "resource.add", "resource.changed", "entity.getField", "entity.setField", "entity.addToField"];
const COMPONENT_REFERENCE_TYPES: readonly string[] = ["entity.hasComponent", "structure.addComponent", "structure.removeComponent"];
const COMPONENT_LIST_SETTINGS: readonly string[] = ["with", "without"];
export const QUERY_NODE_TYPES: readonly string[] = ["query.forEach", "query.count", "query.first"];

export const BLUEPRINT_REFERENCE_SETTINGS: readonly BlueprintReferenceSetting[] = [
    ...FIELD_REFERENCE_TYPES.map((type): BlueprintReferenceSetting => ({type, setting: FIELD_SETTING, kind: "field"})),
    ...COMPONENT_REFERENCE_TYPES.map((type): BlueprintReferenceSetting => ({type, setting: COMPONENT_SETTING, kind: "component"})),
    ...QUERY_NODE_TYPES.flatMap(type => COMPONENT_LIST_SETTINGS.map((setting): BlueprintReferenceSetting => ({type, setting, kind: "components"}))),
    {type: RAISE_EVENT_TYPE, setting: EVENT_SETTING, kind: "raisedEvent"},
];

const NO_REFERENCES: readonly BlueprintReferenceSetting[] = [];
const REFERENCES_BY_TYPE: ReadonlyMap<string, readonly BlueprintReferenceSetting[]> = new Map(BLUEPRINT_REFERENCE_SETTINGS.map(reference => [
    reference.type, BLUEPRINT_REFERENCE_SETTINGS.filter(each => each.type === reference.type),
]));

function isNameList(value: SceneJsonValue | undefined): value is string[] {
    return Array.isArray(value) && value.every(item => typeof item === "string");
}

function renamedValue(reference: BlueprintReferenceSetting, value: SceneJsonValue | undefined, rename: BlueprintReferenceRename): SceneJsonValue | undefined {
    if (typeof value === "string") return rename(reference, value);
    if (!isNameList(value)) return value;
    const renamed = value.map(item => rename(reference, item));
    return renamed.every((item, index) => item === value[index]) ? value : renamed;
}

function renamedNode(node: SceneJsonObject, rename: BlueprintReferenceRename): SceneJsonObject {
    const values = nodeValuesOf(node);
    const changed = (REFERENCES_BY_TYPE.get(nodeTypeOf(node)) ?? NO_REFERENCES).flatMap(reference => {
        const value = values[reference.setting], renamed = renamedValue(reference, value, rename);
        return renamed === value || renamed === undefined ? [] : [[reference.setting, renamed] as const];
    });
    return changed.length === 0 ? node : {...node, values: {...values, ...Object.fromEntries(changed)}};
}

export function withReferencesRenamed(state: BlueprintState, rename: BlueprintReferenceRename): BlueprintState {
    return withNodesChanged(state, node => renamedNode(node, rename));
}

export function withFieldReferencesRenamed(state: BlueprintState, fields: ReadonlyMap<string, string>): BlueprintState {
    if (fields.size === 0) return state;
    return withReferencesRenamed(state, (reference, text) => reference.kind === "field" ? fields.get(text) ?? text : text);
}
