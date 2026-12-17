import type {BlueprintNode, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {BLUEPRINT_VALUE_TYPES, isBlueprintValueType} from "../../engine/blueprints/blueprintValues";
import {describeJson, isSceneJsonObject} from "../../engine/scene/sceneDocument";
import {CUSTOM_EVENT_NODE_TYPE, EVENT_SETTING, PARAMETERS_SETTING, raiseMethodName, RESERVED_PARAMETER_NAMES, UNUSABLE_NAMES} from "./blueprintInteropNames";
import {isIdentifier} from "./blueprintNames";

export type NameProblem = (subject: string, message: string) => void;

export interface CustomEvent {
    readonly name: string;
    readonly parameters: readonly BlueprintParameter[];
}

const IGNORE_PROBLEMS: NameProblem = () => undefined;

export function nameProblemOf(name: string, moduleNames: ReadonlySet<string>): string | undefined {
    if (!isIdentifier(name)) return `${name} must be an identifier: letters, digits, _ and $, not starting with a digit`;
    if (UNUSABLE_NAMES.has(name)) return `${name} is a TypeScript keyword or a global the generated code uses`;
    if (moduleNames.has(name)) return `${name} is already the name of the graph's component, system or one of its functions`;
    return undefined;
}

export function parameterNameProblemOf(name: string, moduleNames: ReadonlySet<string>): string | undefined {
    if (RESERVED_PARAMETER_NAMES.includes(name)) return `${name} is taken; parameters cannot be named ${RESERVED_PARAMETER_NAMES.join(", ")}`;
    return nameProblemOf(name, moduleNames);
}

function parameterAt(value: unknown, subject: string, moduleNames: ReadonlySet<string>, problem: NameProblem): BlueprintParameter | undefined {
    if (!isSceneJsonObject(value) || typeof value.name !== "string" || !isBlueprintValueType(value.type)) {
        problem(subject, `must be {"name", "type"} with a type of ${BLUEPRINT_VALUE_TYPES.join(", ")}, got ${describeJson(value)}`);
        return undefined;
    }
    const nameProblem = parameterNameProblemOf(value.name, moduleNames);
    if (nameProblem !== undefined) problem(`${subject}.name`, nameProblem);
    return nameProblem === undefined ? {name: value.name, type: value.type} : undefined;
}

export function eventParametersOf(value: unknown, subject: string, moduleNames: ReadonlySet<string>, problem: NameProblem): BlueprintParameter[] | undefined {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
        problem(subject, `lists the event's parameters as [{"name", "type"}], got ${describeJson(value)}`);
        return undefined;
    }
    const parameters = value.map((item, index) => parameterAt(item, `${subject}[${index}]`, moduleNames, problem));
    const named = parameters.filter(parameter => parameter !== undefined);
    const duplicate = named.findIndex((parameter, index) => named.findIndex(other => other.name === parameter.name) !== index);
    if (duplicate >= 0) problem(subject, `names the parameter ${named[duplicate].name} twice`);
    return named.length === parameters.length && duplicate < 0 ? named : undefined;
}

export function eventNameOf(value: unknown, subject: string, problem: NameProblem): string | undefined {
    if (typeof value !== "string" || !isIdentifier(value)) {
        problem(subject, `names the event with an identifier, got ${describeJson(value)}`);
        return undefined;
    }
    if (!UNUSABLE_NAMES.has(value)) return value;
    problem(subject, `${value} is a TypeScript keyword or a global the generated code uses`);
    return undefined;
}

export function customEventDeclarers(nodes: readonly BlueprintNode[]): ReadonlyMap<string, string> {
    const declarers = new Map<string, string>();
    for (const node of nodes) {
        const name = node.values[EVENT_SETTING];
        if (node.type !== CUSTOM_EVENT_NODE_TYPE || typeof name !== "string" || declarers.has(raiseMethodName(name))) continue;
        declarers.set(raiseMethodName(name), node.id);
    }
    return declarers;
}

export function declaredCustomEvents(nodes: readonly BlueprintNode[], moduleNames: ReadonlySet<string>): ReadonlyMap<string, CustomEvent> {
    const declarers = new Set(customEventDeclarers(nodes).values());
    const events = new Map<string, CustomEvent>();
    for (const node of nodes) {
        const name = declarers.has(node.id) ? eventNameOf(node.values[EVENT_SETTING], EVENT_SETTING, IGNORE_PROBLEMS) : undefined;
        if (name === undefined) continue;
        const parameters = eventParametersOf(node.values[PARAMETERS_SETTING], PARAMETERS_SETTING, moduleNames, IGNORE_PROBLEMS);
        if (parameters !== undefined) events.set(name, {name, parameters});
    }
    return events;
}
