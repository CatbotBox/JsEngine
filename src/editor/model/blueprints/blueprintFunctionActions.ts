import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {withRenamedEvent} from "./blueprintCustomEventEdits";
import {calledFunctionOf, freshFunctionName, withFunction, withFunctionExported, withoutFunction, withRenamedFunction} from "./blueprintFunctionEdits";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {nodeIdOf, nodesOf} from "./blueprintGraphJson";
import {withAddedParameter, withoutParameter, withRenamedParameter, withRetypedParameter} from "./blueprintParameterEdits";
import type {BlueprintParameterList} from "./blueprintParameterEdits";
import {EVENT_GRAPH, functionIndexOf, graphHolding, NO_FUNCTION_INDEX} from "./blueprintShownGraph";

export const ADD_FUNCTION_LABEL = "Add Function";
export const RENAME_FUNCTION_LABEL = "Rename Function";
export const REMOVE_FUNCTION_LABEL = "Remove Function";
export const EXPORT_FUNCTION_LABEL = "Change Function Export";
export const ADD_PARAMETER_LABEL = "Add Parameter";
export const RENAME_PARAMETER_LABEL = "Rename Parameter";
export const RETYPE_PARAMETER_LABEL = "Change Parameter Type";
export const REMOVE_PARAMETER_LABEL = "Remove Parameter";
export const RENAME_EVENT_LABEL = "Rename Event";

export function addFunction(editor: BlueprintGraphEditing): string | undefined {
    const state = editor.fileState;
    if (state === undefined) return undefined;
    const name = freshFunctionName(state);
    return editor.applyToFile(ADD_FUNCTION_LABEL, file => withFunction(file, name), name) ? name : undefined;
}

export function renameFunction(editor: BlueprintGraphEditing, from: string, to: string): boolean {
    const shown = editor.graph === from ? to : editor.graph;
    return editor.applyToFile(RENAME_FUNCTION_LABEL, file => withRenamedFunction(file, from, to), shown);
}

export function removeFunction(editor: BlueprintGraphEditing, name: string): boolean {
    const shown = editor.graph === name ? EVENT_GRAPH : editor.graph;
    return editor.applyToFile(REMOVE_FUNCTION_LABEL, file => withoutFunction(file, name), shown);
}

export function setFunctionExported(editor: BlueprintGraphEditing, name: string, exported: boolean): boolean {
    return editor.applyToFile(EXPORT_FUNCTION_LABEL, file => withFunctionExported(file, name, exported), editor.graph);
}

export function addParameter(editor: BlueprintGraphEditing, list: BlueprintParameterList, name: string, type: BlueprintValueType): boolean {
    return editor.applyToFile(ADD_PARAMETER_LABEL, file => withAddedParameter(file, list, name, type), editor.graph);
}

export function renameParameter(editor: BlueprintGraphEditing, list: BlueprintParameterList, from: string, to: string): boolean {
    return editor.applyToFile(RENAME_PARAMETER_LABEL, file => withRenamedParameter(file, list, from, to), editor.graph);
}

export function retypeParameter(editor: BlueprintGraphEditing, list: BlueprintParameterList, name: string, type: BlueprintValueType): boolean {
    return editor.applyToFile(RETYPE_PARAMETER_LABEL, file => withRetypedParameter(file, list, name, type), editor.graph);
}

export function removeParameter(editor: BlueprintGraphEditing, list: BlueprintParameterList, name: string): boolean {
    return editor.applyToFile(REMOVE_PARAMETER_LABEL, file => withoutParameter(file, list, name), editor.graph);
}

export function renameEvent(editor: BlueprintGraphEditing, nodeId: string, to: string): boolean {
    return editor.applyToFile(RENAME_EVENT_LABEL, file => withRenamedEvent(file, nodeId, to), editor.graph);
}

export function openCalledFunction(editor: BlueprintGraphEditing, nodeId: string): boolean {
    const state = editor.state, file = editor.fileState;
    const node = state === undefined ? undefined : nodesOf(state).find(each => nodeIdOf(each) === nodeId);
    const called = node === undefined ? undefined : calledFunctionOf(node);
    if (file === undefined || called === undefined || functionIndexOf(file, called) === NO_FUNCTION_INDEX) return false;
    editor.showGraph(called);
    return true;
}

export function showGraphHolding(editor: BlueprintGraphEditing, nodeId: string): boolean {
    const graph = editor.fileState === undefined ? undefined : graphHolding(editor.fileState, nodeId);
    if (graph === undefined) return false;
    editor.showGraph(graph);
    return true;
}
