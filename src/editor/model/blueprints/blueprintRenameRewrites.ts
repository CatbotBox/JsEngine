import {blueprintJsonText} from "../../../engine/blueprints/blueprintFile";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {EVENT_SETTING, RAISE_EVENT_TYPE} from "./blueprintCustomEventEdits";
import {blueprintStateOf} from "./blueprintFileAccess";
import {nodeIdOf, nodeTypeOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {allNodesOf, withNodesChanged, withoutPin, withRenamedPin} from "./blueprintPinEdits";
import type {BlueprintEventRename, BlueprintRenames} from "./blueprintRenames";

export type BlueprintReferenceKind = "field" | "component" | "raisedEvent";

export interface BlueprintReferenceSetting {
    readonly type: string;
    readonly setting: string;
    readonly kind: BlueprintReferenceKind;
}

const MEMBER_SEPARATOR = ".";
const NOT_FOUND = -1;
const FIELD_SETTING = "field";
const COMPONENT_SETTING = "component";
const ORDER_SETTINGS: readonly string[] = ["after", "before"];
const FIELD_REFERENCE_TYPES: readonly string[] = ["field.get", "field.set", "field.add", "resource.get", "entity.getField", "entity.setField", "entity.addToField"];
const COMPONENT_REFERENCE_TYPES: readonly string[] = ["entity.hasComponent", "structure.addComponent", "structure.removeComponent"];

export const BLUEPRINT_REFERENCE_SETTINGS: readonly BlueprintReferenceSetting[] = [
    ...FIELD_REFERENCE_TYPES.map((type): BlueprintReferenceSetting => ({type, setting: FIELD_SETTING, kind: "field"})),
    ...COMPONENT_REFERENCE_TYPES.map((type): BlueprintReferenceSetting => ({type, setting: COMPONENT_SETTING, kind: "component"})),
    {type: RAISE_EVENT_TYPE, setting: EVENT_SETTING, kind: "raisedEvent"},
];

const REFERENCE_BY_TYPE: ReadonlyMap<string, BlueprintReferenceSetting> = new Map(BLUEPRINT_REFERENCE_SETTINGS.map(reference => [reference.type, reference]));

function renamedTypeReference(text: string, typeNames: ReadonlyMap<string, string>): string {
    const separator = text.indexOf(MEMBER_SEPARATOR), typeName = separator === NOT_FOUND ? text : text.slice(0, separator);
    const renamed = typeNames.get(typeName);
    return renamed === undefined ? text : `${renamed}${text.slice(typeName.length)}`;
}

function renamedReference(reference: BlueprintReferenceSetting, text: string, renames: BlueprintRenames): string {
    const event = reference.kind === "raisedEvent" ? renames.raisedEvents.get(text) : undefined;
    return event?.to ?? renamedTypeReference(text, renames.typeNames);
}

function renamedNode(node: SceneJsonObject, renames: BlueprintRenames): SceneJsonObject {
    const reference = REFERENCE_BY_TYPE.get(nodeTypeOf(node)), values = nodeValuesOf(node);
    const text = reference === undefined ? undefined : values[reference.setting];
    if (reference === undefined || typeof text !== "string") return node;
    const renamed = renamedReference(reference, text, renames);
    return renamed === text ? node : {...node, values: {...values, [reference.setting]: renamed}};
}

function renamedSystems(value: SceneJsonValue, systemNames: ReadonlyMap<string, string>): SceneJsonValue {
    return Array.isArray(value) ? value.map(name => typeof name === "string" ? systemNames.get(name) ?? name : name) : value;
}

function withSystemsRenamed(state: BlueprintState, systemNames: ReadonlyMap<string, string>): BlueprintState {
    const settings = state.settings;
    if (!isSceneJsonObject(settings) || systemNames.size === 0) return state;
    const ordered = ORDER_SETTINGS.filter(key => settings[key] !== undefined).map(key => [key, renamedSystems(settings[key], systemNames)]);
    return {...state, settings: {...settings, ...Object.fromEntries(ordered)}};
}

function raisesOf(state: BlueprintState, event: string): ReadonlySet<string> {
    return new Set(allNodesOf(state).filter(node => nodeTypeOf(node) === RAISE_EVENT_TYPE && nodeValuesOf(node)[EVENT_SETTING] === event).map(nodeIdOf));
}

function withRaisePinsChanged(state: BlueprintState, raises: ReadonlySet<string>, rename: BlueprintEventRename): BlueprintState {
    if (raises.size === 0) return state;
    let changed = state;
    for (const pin of rename.parameters.removed) changed = withoutPin(changed, raises, pin);
    for (const [from, to] of rename.parameters.renamed) changed = withRenamedPin(changed, {nodeIds: raises, from, to});
    return changed;
}

export function withRenamesApplied(state: BlueprintState, renames: BlueprintRenames): BlueprintState {
    let renamed = withNodesChanged(withSystemsRenamed(state, renames.systemNames), node => renamedNode(node, renames));
    for (const [event, rename] of renames.raisedEvents) renamed = withRaisePinsChanged(renamed, raisesOf(state, event), rename);
    return blueprintJsonText(renamed) === blueprintJsonText(state) ? state : renamed;
}

export function withRenamesAppliedToText(text: string, path: string, renames: BlueprintRenames): string {
    const state = blueprintStateOf(text, path), renamed = withRenamesApplied(state, renames);
    return renamed === state ? text : blueprintJsonText(renamed);
}
