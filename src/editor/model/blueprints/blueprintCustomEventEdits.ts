import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {BlueprintPaletteEntry} from "../../project/blueprintReportApi";
import {nodeIdOf, nodeTypeOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {identifierProblem, parametersIn} from "./blueprintParameterEdits";
import type {BlueprintParameterList} from "./blueprintParameterEdits";
import {allNodesOf, withNodesChanged} from "./blueprintPinEdits";
import {EXEC_PIN_TYPE} from "./blueprintPinRules";

export const CUSTOM_EVENT_TYPE = "event.custom";
export const RAISE_EVENT_TYPE = "event.raise";
export const EVENT_SETTING = "event";
export const PARAMETERS_SETTING = "parameters";
export const CUSTOM_EVENT_TITLE = "Custom Event";
export const CUSTOM_EVENT_CATEGORY = "Events";

const FRESH_EVENT_BASE = "event";
const FRESH_PARAMETER_BASE = "parameter";
const FIRST_FRESH_NUMBER = 1;
const EXEC_THEN = "then";
const RAISED_SEPARATOR = ".";
const NO_COMPONENT = "";

export function customEventNameOf(node: SceneJsonObject): string | undefined {
    const name = nodeValuesOf(node)[EVENT_SETTING];
    return nodeTypeOf(node) === CUSTOM_EVENT_TYPE && typeof name === "string" ? name : undefined;
}

function customEventNodes(state: BlueprintState, name: string): readonly SceneJsonObject[] {
    return allNodesOf(state).filter(node => customEventNameOf(node) === name);
}

function nodeNamed(state: BlueprintState, nodeId: string): SceneJsonObject | undefined {
    return allNodesOf(state).find(node => nodeIdOf(node) === nodeId);
}

function raisedNameOf(state: BlueprintState, event: string): string {
    const component = isSceneJsonObject(state.component) ? String(state.component.name) : NO_COMPONENT;
    return `${component}${RAISED_SEPARATOR}${event}`;
}

function raisesOf(state: BlueprintState, event: string): readonly SceneJsonObject[] {
    const raised = raisedNameOf(state, event);
    return allNodesOf(state).filter(node => nodeTypeOf(node) === RAISE_EVENT_TYPE && nodeValuesOf(node)[EVENT_SETTING] === raised);
}

export function eventNameProblem(state: BlueprintState, name: string, renamedFromOrUndefined?: string): string | undefined {
    const problem = identifierProblem(name);
    if (problem !== undefined) return problem;
    if (name !== renamedFromOrUndefined && customEventNodes(state, name).length > 0) return `A custom event named ${name} already exists`;
    return undefined;
}

export function freshEventName(state: BlueprintState): string {
    for (let number = FIRST_FRESH_NUMBER; ; number++) {
        const name = `${FRESH_EVENT_BASE}${number}`;
        if (eventNameProblem(state, name) === undefined) return name;
    }
}

function withNodeValuesChanged(state: BlueprintState, nodeIds: ReadonlySet<string>, values: SceneJsonObject): BlueprintState {
    return withNodesChanged(state, node => nodeIds.has(nodeIdOf(node)) ? {...node, values: {...nodeValuesOf(node), ...values}} : node);
}

export function withRenamedEvent(state: BlueprintState, nodeId: string, to: string): BlueprintState {
    const node = nodeNamed(state, nodeId), from = node === undefined ? undefined : customEventNameOf(node);
    if (from === undefined || from === to || eventNameProblem(state, to, from) !== undefined) return state;
    const renamed = withNodeValuesChanged(state, new Set([nodeId]), {[EVENT_SETTING]: to});
    if (customEventNodes(renamed, from).length > 0) return renamed;
    return withNodeValuesChanged(renamed, new Set(raisesOf(state, from).map(nodeIdOf)), {[EVENT_SETTING]: raisedNameOf(state, to)});
}

export function eventParameterList(nodeId: string): BlueprintParameterList {
    const eventOf = (state: BlueprintState): SceneJsonObject | undefined => {
        const node = nodeNamed(state, nodeId);
        return node !== undefined && customEventNameOf(node) !== undefined ? node : undefined;
    };
    const parametersOf = (state: BlueprintState): readonly SceneJsonObject[] => {
        const node = eventOf(state);
        return node === undefined ? [] : parametersIn(nodeValuesOf(node)[PARAMETERS_SETTING]);
    };
    return {
        freshNameBase: FRESH_PARAMETER_BASE,
        parametersOf,
        withParameters: (state, parameters) => withNodeValuesChanged(state, new Set([nodeId]), {[PARAMETERS_SETTING]: [...parameters]}),
        takenNamesOf: state => parametersOf(state).map(parameter => String(parameter.name)),
        holdersOf: state => {
            const node = eventOf(state), name = node === undefined ? undefined : customEventNameOf(node);
            return new Set(name === undefined ? [] : [nodeId, ...raisesOf(state, name).map(nodeIdOf)]);
        },
    };
}

export function customEventPaletteEntry(state: BlueprintState): BlueprintPaletteEntry {
    return {
        title: CUSTOM_EVENT_TITLE,
        category: CUSTOM_EVENT_CATEGORY,
        type: CUSTOM_EVENT_TYPE,
        values: {[EVENT_SETTING]: freshEventName(state), [PARAMETERS_SETTING]: []},
        pins: [{name: EXEC_THEN, direction: "out", type: EXEC_PIN_TYPE}],
    };
}
