import type {LaunchParameters} from "../../engine/project/launchParameters";
import {PROJECT_QUERY_PARAMETER} from "../project/projectServerApi";

export type LaunchParameterLookup = Pick<LaunchParameters, "get">;

export const NESTED_PROJECT_PARAMETER = "nested-project";
export const NESTING_DEPTH_PARAMETER = "nesting-depth";
export const MAX_NESTING_DEPTH = 2;

const TOP_LEVEL_DEPTH = 0;
const ONE_LEVEL_DEEPER = 1;
const WHOLE_NUMBER = /^\d+$/;
const ABSENT = "";

function trimmedParameterOf(parametersOrNone: LaunchParameterLookup | undefined, name: string): string {
    return parametersOrNone?.get(name)?.trim() ?? ABSENT;
}

export function nestingDepthOf(parametersOrNone: LaunchParameterLookup | undefined): number {
    const text = trimmedParameterOf(parametersOrNone, NESTING_DEPTH_PARAMETER);
    if (text.length === 0) return TOP_LEVEL_DEPTH;
    return WHOLE_NUMBER.test(text) ? Number(text) : MAX_NESTING_DEPTH;
}

export function launchedInsideAnEditor(parametersOrNone: LaunchParameterLookup | undefined): boolean {
    return nestingDepthOf(parametersOrNone) > TOP_LEVEL_DEPTH;
}

export function nestingRefusalOf(parametersOrNone: LaunchParameterLookup | undefined): string | undefined {
    const depth = nestingDepthOf(parametersOrNone);
    if (depth < MAX_NESTING_DEPTH) return undefined;
    return `This editor runs ${depth} levels deep inside other editors, the most allowed (${MAX_NESTING_DEPTH}), so it opens no project`;
}

export function projectWorldQueryOf(parametersOrNone: LaunchParameterLookup | undefined): string {
    const query = new URLSearchParams({[NESTING_DEPTH_PARAMETER]: String(nestingDepthOf(parametersOrNone) + ONE_LEVEL_DEEPER)});
    const nestedProject = trimmedParameterOf(parametersOrNone, NESTED_PROJECT_PARAMETER);
    if (nestedProject.length > 0) query.set(PROJECT_QUERY_PARAMETER, nestedProject);
    return query.toString();
}
