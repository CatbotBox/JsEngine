import {defaultBlueprintValue, isBlueprintValue, isBlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {BlueprintValue, BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import type {SceneJsonObject, SceneJsonValue} from "../../../engine/scene/sceneDocument";
import {nodeValuesOf, variablesOf, withVariables} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {componentNameOf, fieldReferenceOf} from "./blueprintCustomEventEdits";
import {identifierProblem} from "./blueprintParameterEdits";
import {withNodesChanged} from "./blueprintPinEdits";
import {withFieldReferencesRenamed} from "./blueprintReferenceSettings";

export const VARIABLE_SETTING = "variable";

function valueJson(value: BlueprintValue): SceneJsonValue {
    return value !== null && typeof value === "object" ? [...value] : value;
}

function variableNamed(state: BlueprintState, name: string): SceneJsonObject | undefined {
    return variablesOf(state).find(variable => variable.name === name);
}

export function variableTypeOf(state: BlueprintState, name: string): BlueprintValueType | undefined {
    const type = variableNamed(state, name)?.type;
    return isBlueprintValueType(type) ? type : undefined;
}

export function variableNameProblem(state: BlueprintState, name: string, renamedFromOrUndefined?: string): string | undefined {
    const problem = identifierProblem(name);
    if (problem !== undefined) return problem;
    if (name !== renamedFromOrUndefined && variableNamed(state, name) !== undefined) return `A variable named ${name} already exists`;
    return undefined;
}

function withVariableChanged(state: BlueprintState, name: string, change: (variable: SceneJsonObject) => SceneJsonObject): BlueprintState {
    return withVariables(state, variablesOf(state).map(variable => variable.name === name ? change(variable) : variable));
}

export function withVariable(state: BlueprintState, name: string, type: BlueprintValueType): BlueprintState {
    if (variableNameProblem(state, name) !== undefined) return state;
    return withVariables(state, [...variablesOf(state), {name, type, default: valueJson(defaultBlueprintValue(type))}]);
}

export function withRenamedVariable(state: BlueprintState, from: string, to: string): BlueprintState {
    if (from === to || variableNamed(state, from) === undefined || variableNameProblem(state, to, from) !== undefined) return state;
    const renamed = withVariableChanged(state, from, variable => ({...variable, name: to}));
    const used = withNodesChanged(renamed, node => {
        const values = nodeValuesOf(node);
        return values[VARIABLE_SETTING] === from ? {...node, values: {...values, [VARIABLE_SETTING]: to}} : node;
    });
    const component = componentNameOf(state);
    return withFieldReferencesRenamed(used, new Map([[fieldReferenceOf(component, from), fieldReferenceOf(component, to)]]));
}

export function withRetypedVariable(state: BlueprintState, name: string, type: BlueprintValueType): BlueprintState {
    return withVariableChanged(state, name, variable => {
        const kept = variable.default;
        return {...variable, type, default: isBlueprintValue(type, kept) ? kept : valueJson(defaultBlueprintValue(type))};
    });
}

export function withoutVariable(state: BlueprintState, name: string): BlueprintState {
    return withVariables(state, variablesOf(state).filter(variable => variable.name !== name));
}

export function withVariableDefault(state: BlueprintState, name: string, value: BlueprintValue): BlueprintState {
    const type = variableTypeOf(state, name);
    if (type === undefined || !isBlueprintValue(type, value)) return state;
    return withVariableChanged(state, name, variable => ({...variable, default: valueJson(value)}));
}
