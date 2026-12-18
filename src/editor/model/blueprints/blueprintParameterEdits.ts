import type {BlueprintParameter} from "../../../engine/blueprints/blueprintDocument";
import {isBlueprintValue, isBlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {isSceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import type {BlueprintState} from "./blueprintGraphJson";
import {withoutPin, withPinValuesKept, withRenamedPin} from "./blueprintPinEdits";

export interface BlueprintParameterList {
    readonly freshNameBase: string;

    parametersOf(state: BlueprintState): readonly SceneJsonObject[];

    withParameters(state: BlueprintState, parameters: readonly SceneJsonObject[]): BlueprintState;

    takenNamesOf(state: BlueprintState): readonly string[];

    holdersOf(state: BlueprintState): ReadonlySet<string>;
}

export const RESERVED_PARAMETER_NAMES: readonly string[] = ["in", "then", "world", "entity", "event", "function", "parameters"];

const IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const FIRST_FRESH_NUMBER = 1;

export function identifierProblem(name: string): string | undefined {
    return IDENTIFIER_PATTERN.test(name) ? undefined : `${JSON.stringify(name)} must be an identifier: letters, digits, _ and $, not starting with a digit`;
}

export function parametersIn(value: SceneJsonValue | undefined): readonly SceneJsonObject[] {
    return Array.isArray(value) ? value.filter(isSceneJsonObject) : [];
}

export function decodedParametersIn(value: SceneJsonValue | undefined): readonly BlueprintParameter[] {
    return parametersIn(value).flatMap(each => typeof each.name === "string" && isBlueprintValueType(each.type) ? [{name: each.name, type: each.type}] : []);
}

export function parameterNameProblem(state: BlueprintState, list: BlueprintParameterList, name: string, renamedFromOrUndefined?: string): string | undefined {
    const problem = identifierProblem(name);
    if (problem !== undefined) return problem;
    if (RESERVED_PARAMETER_NAMES.includes(name)) return `${name} is taken; parameters cannot be named ${RESERVED_PARAMETER_NAMES.join(", ")}`;
    if (name !== renamedFromOrUndefined && list.takenNamesOf(state).includes(name)) return `${name} is already a parameter here`;
    return undefined;
}

export function freshParameterName(state: BlueprintState, list: BlueprintParameterList): string {
    for (let number = FIRST_FRESH_NUMBER; ; number++) {
        const name = `${list.freshNameBase}${number}`;
        if (parameterNameProblem(state, list, name) === undefined) return name;
    }
}

function hasParameter(state: BlueprintState, list: BlueprintParameterList, name: string): boolean {
    return list.parametersOf(state).some(parameter => parameter.name === name);
}

function withParameterChanged(state: BlueprintState, list: BlueprintParameterList, name: string, change: (parameter: SceneJsonObject) => SceneJsonObject): BlueprintState {
    return list.withParameters(state, list.parametersOf(state).map(parameter => parameter.name === name ? change(parameter) : parameter));
}

export function withAddedParameter(state: BlueprintState, list: BlueprintParameterList, name: string, type: BlueprintValueType): BlueprintState {
    if (parameterNameProblem(state, list, name) !== undefined) return state;
    return list.withParameters(state, [...list.parametersOf(state), {name, type}]);
}

export function withRenamedParameter(state: BlueprintState, list: BlueprintParameterList, from: string, to: string): BlueprintState {
    if (from === to || !hasParameter(state, list, from) || parameterNameProblem(state, list, to, from) !== undefined) return state;
    const renamed = withParameterChanged(state, list, from, parameter => ({...parameter, name: to}));
    return withRenamedPin(renamed, {nodeIds: list.holdersOf(state), from, to});
}

export function withRetypedParameter(state: BlueprintState, list: BlueprintParameterList, name: string, type: BlueprintValueType): BlueprintState {
    if (!hasParameter(state, list, name)) return state;
    const retyped = withParameterChanged(state, list, name, parameter => ({...parameter, type}));
    return withPinValuesKept(retyped, list.holdersOf(state), name, value => isBlueprintValue(type, value));
}

export function withoutParameter(state: BlueprintState, list: BlueprintParameterList, name: string): BlueprintState {
    if (!hasParameter(state, list, name)) return state;
    const removed = list.withParameters(state, list.parametersOf(state).filter(parameter => parameter.name !== name));
    return withoutPin(removed, list.holdersOf(state), name);
}
