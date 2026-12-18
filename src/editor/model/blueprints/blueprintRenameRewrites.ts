import {blueprintJsonText} from "../../../engine/blueprints/blueprintFile";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {EVENT_SETTING, MEMBER_SEPARATOR, RAISE_EVENT_TYPE} from "./blueprintCustomEventEdits";
import {blueprintStateOf} from "./blueprintFileAccess";
import {nodeIdOf, nodeTypeOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {allNodesOf, withoutPin, withRenamedPin} from "./blueprintPinEdits";
import {withReferencesRenamed} from "./blueprintReferenceSettings";
import type {BlueprintReferenceSetting} from "./blueprintReferenceSettings";
import type {BlueprintEventRename, BlueprintRenames} from "./blueprintRenames";

const NOT_FOUND = -1;
const ORDER_SETTINGS: readonly string[] = ["after", "before"];

function renamedTypeReference(text: string, typeNames: ReadonlyMap<string, string>): string {
    const separator = text.indexOf(MEMBER_SEPARATOR), typeName = separator === NOT_FOUND ? text : text.slice(0, separator);
    const renamed = typeNames.get(typeName);
    return renamed === undefined ? text : `${renamed}${text.slice(typeName.length)}`;
}

function exactRenameOf(reference: BlueprintReferenceSetting, text: string, renames: BlueprintRenames): string | undefined {
    if (reference.kind === "raisedEvent") return renames.raisedEvents.get(text)?.to;
    return reference.kind === "field" ? renames.fields.get(text) : undefined;
}

function renamedReference(reference: BlueprintReferenceSetting, text: string, renames: BlueprintRenames): string {
    return exactRenameOf(reference, text, renames) ?? renamedTypeReference(text, renames.typeNames);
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
    let renamed = withReferencesRenamed(withSystemsRenamed(state, renames.systemNames), (reference, text) => renamedReference(reference, text, renames));
    for (const [event, rename] of renames.raisedEvents) renamed = withRaisePinsChanged(renamed, raisesOf(state, event), rename);
    return blueprintJsonText(renamed) === blueprintJsonText(state) ? state : renamed;
}

export function withRenamesAppliedToText(text: string, path: string, renames: BlueprintRenames): string {
    const state = blueprintStateOf(text, path), renamed = withRenamesApplied(state, renames);
    return renamed === state ? text : blueprintJsonText(renamed);
}
