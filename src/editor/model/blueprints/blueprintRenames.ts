import {componentNameOf, customEventNameOf, NO_COMPONENT, PARAMETERS_SETTING, raisedEventName} from "./blueprintCustomEventEdits";
import {nodeIdOf, nodesOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {parametersIn} from "./blueprintParameterEdits";

export interface BlueprintParameterChanges {
    readonly renamed: ReadonlyMap<string, string>;
    readonly removed: readonly string[];
}

export interface BlueprintEventRename {
    readonly to: string;
    readonly parameters: BlueprintParameterChanges;
}

export interface BlueprintRenames {
    readonly typeNames: ReadonlyMap<string, string>;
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

export function parameterChanges(before: readonly string[], after: readonly string[]): BlueprintParameterChanges {
    const renamed = new Map<string, string>(), removed: string[] = [];
    before.forEach((name, index) => {
        if (after.includes(name)) return;
        const inItsPlace = after[index];
        if (inItsPlace !== undefined && !before.includes(inItsPlace)) renamed.set(name, inItsPlace);
        else removed.push(name);
    });
    return {renamed, removed};
}

function hasParameterChanges(changes: BlueprintParameterChanges): boolean {
    return changes.renamed.size > 0 || changes.removed.length > 0;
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
        const parameters = parameterChanges(event.parameters, now.parameters);
        if (from !== to || hasParameterChanges(parameters)) renames.set(from, {to, parameters});
    }
    return renames;
}

function componentRenames(from: string, to: string, suffixes: readonly string[]): ReadonlyMap<string, string> {
    if (from === to || from === NO_COMPONENT || to === NO_COMPONENT) return new Map();
    return new Map(suffixes.map(suffix => [`${from}${suffix}`, `${to}${suffix}`]));
}

export function blueprintRenamesOf(saved: BlueprintState, saving: BlueprintState): BlueprintRenames {
    const from = componentNameOf(saved), to = componentNameOf(saving);
    return {
        typeNames: componentRenames(from, to, [NO_SUFFIX, STARTED_TAG_SUFFIX]),
        systemNames: componentRenames(from, to, [SYSTEM_SUFFIX]),
        raisedEvents: eventRenames(saved, saving),
    };
}

export function hasRenames(renames: BlueprintRenames): boolean {
    return renames.typeNames.size > 0 || renames.systemNames.size > 0 || renames.raisedEvents.size > 0;
}
