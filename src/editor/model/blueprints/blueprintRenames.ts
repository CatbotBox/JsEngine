import type {ResourceFieldRename} from "../resourceFieldRename";
import {componentNameOf, customEventNameOf, fieldReferenceOf, NO_COMPONENT, PARAMETERS_SETTING, raisedEventName} from "./blueprintCustomEventEdits";
import {nodeIdOf, nodesOf, nodeValuesOf, variablesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {hasNameChanges, nameChanges} from "./blueprintNameChanges";
import type {BlueprintNameChanges} from "./blueprintNameChanges";
import {parametersIn} from "./blueprintParameterEdits";

export interface BlueprintEventRename {
    readonly to: string;
    readonly parameters: BlueprintNameChanges;
}

export interface BlueprintRenames {
    readonly typeNames: ReadonlyMap<string, string>;
    readonly fields: ReadonlyMap<string, string>;
    readonly systemNames: ReadonlyMap<string, string>;
    readonly raisedEvents: ReadonlyMap<string, BlueprintEventRename>;
}

interface DeclaredEvent {
    readonly nodeId: string;
    readonly name: string;
    readonly parameters: readonly string[];
}

export const STARTED_TAG_SUFFIX = "Started";
export const SYSTEM_SUFFIX = "System";

const NO_SUFFIX = "";
const NO_NAMES: ReadonlyMap<string, string> = new Map();
const NO_EVENTS: ReadonlyMap<string, BlueprintEventRename> = new Map();

function declaredEvents(state: BlueprintState): ReadonlyMap<string, DeclaredEvent> {
    const declared = new Map<string, DeclaredEvent>();
    for (const node of nodesOf(state)) {
        const name = customEventNameOf(node);
        if (name === undefined || declared.has(name)) continue;
        const parameters = parametersIn(nodeValuesOf(node)[PARAMETERS_SETTING]).map(parameter => String(parameter.name));
        declared.set(name, {nodeId: nodeIdOf(node), name, parameters});
    }
    return declared;
}

function eventRenames(saved: BlueprintState, saving: BlueprintState): ReadonlyMap<string, BlueprintEventRename> {
    const before = declaredEvents(saved), after = declaredEvents(saving);
    const afterByNode = new Map([...after.values()].map(event => [event.nodeId, event]));
    const componentBefore = componentNameOf(saved), componentAfter = componentNameOf(saving);
    const renames = new Map<string, BlueprintEventRename>();
    for (const event of before.values()) {
        const now = afterByNode.get(event.nodeId);
        if (now === undefined || (now.name !== event.name && after.has(event.name))) continue;
        const from = raisedEventName(componentBefore, event.name), to = raisedEventName(componentAfter, now.name);
        const parameters = nameChanges(event.parameters, now.parameters);
        if (from !== to || hasNameChanges(parameters)) renames.set(from, {to, parameters});
    }
    return renames;
}

function variableNamesOf(state: BlueprintState): readonly string[] {
    return variablesOf(state).map(variable => String(variable.name));
}

function fieldRenames(saved: BlueprintState, saving: BlueprintState): ReadonlyMap<string, string> {
    const componentBefore = componentNameOf(saved), componentAfter = componentNameOf(saving);
    const {renamed} = nameChanges(variableNamesOf(saved), variableNamesOf(saving));
    return new Map([...renamed].map(([from, to]) => [fieldReferenceOf(componentBefore, from), fieldReferenceOf(componentAfter, to)]));
}

function componentRenames(from: string, to: string, suffixes: readonly string[]): ReadonlyMap<string, string> {
    if (from === to || from === NO_COMPONENT || to === NO_COMPONENT) return new Map();
    return new Map(suffixes.map(suffix => [`${from}${suffix}`, `${to}${suffix}`]));
}

export function blueprintRenamesOf(saved: BlueprintState, saving: BlueprintState): BlueprintRenames {
    const from = componentNameOf(saved), to = componentNameOf(saving);
    return {
        typeNames: componentRenames(from, to, [NO_SUFFIX, STARTED_TAG_SUFFIX]),
        fields: fieldRenames(saved, saving),
        systemNames: componentRenames(from, to, [SYSTEM_SUFFIX]),
        raisedEvents: eventRenames(saved, saving),
    };
}

export function hasRenames(renames: BlueprintRenames): boolean {
    return renames.typeNames.size > 0 || renames.fields.size > 0 || renames.systemNames.size > 0 || renames.raisedEvents.size > 0;
}

export function resourceFieldRenames({type, from, to}: ResourceFieldRename): BlueprintRenames {
    return {typeNames: NO_NAMES, fields: new Map([[fieldReferenceOf(type, from), fieldReferenceOf(type, to)]]), systemNames: NO_NAMES, raisedEvents: NO_EVENTS};
}
