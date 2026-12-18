import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {EVENT_SETTING, RAISE_EVENT_TYPE} from "./blueprintCustomEventEdits";
import {nodeTypeOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withNodesChanged} from "./blueprintPinEdits";

export type BlueprintReferenceKind = "field" | "component" | "raisedEvent";

export interface BlueprintReferenceSetting {
    readonly type: string;
    readonly setting: string;
    readonly kind: BlueprintReferenceKind;
}

export type BlueprintReferenceRename = (reference: BlueprintReferenceSetting, text: string) => string;

const FIELD_SETTING = "field";
const COMPONENT_SETTING = "component";
const FIELD_REFERENCE_TYPES: readonly string[] = ["field.get", "field.set", "field.add", "resource.get", "entity.getField", "entity.setField", "entity.addToField"];
const COMPONENT_REFERENCE_TYPES: readonly string[] = ["entity.hasComponent", "structure.addComponent", "structure.removeComponent"];

export const BLUEPRINT_REFERENCE_SETTINGS: readonly BlueprintReferenceSetting[] = [
    ...FIELD_REFERENCE_TYPES.map((type): BlueprintReferenceSetting => ({type, setting: FIELD_SETTING, kind: "field"})),
    ...COMPONENT_REFERENCE_TYPES.map((type): BlueprintReferenceSetting => ({type, setting: COMPONENT_SETTING, kind: "component"})),
    {type: RAISE_EVENT_TYPE, setting: EVENT_SETTING, kind: "raisedEvent"},
];

const REFERENCE_BY_TYPE: ReadonlyMap<string, BlueprintReferenceSetting> = new Map(BLUEPRINT_REFERENCE_SETTINGS.map(reference => [reference.type, reference]));

function renamedNode(node: SceneJsonObject, rename: BlueprintReferenceRename): SceneJsonObject {
    const reference = REFERENCE_BY_TYPE.get(nodeTypeOf(node)), values = nodeValuesOf(node);
    const text = reference === undefined ? undefined : values[reference.setting];
    if (reference === undefined || typeof text !== "string") return node;
    const renamed = rename(reference, text);
    return renamed === text ? node : {...node, values: {...values, [reference.setting]: renamed}};
}

export function withReferencesRenamed(state: BlueprintState, rename: BlueprintReferenceRename): BlueprintState {
    return withNodesChanged(state, node => renamedNode(node, rename));
}

export function withFieldReferencesRenamed(state: BlueprintState, fields: ReadonlyMap<string, string>): BlueprintState {
    if (fields.size === 0) return state;
    return withReferencesRenamed(state, (reference, text) => reference.kind === "field" ? fields.get(text) ?? text : text);
}
