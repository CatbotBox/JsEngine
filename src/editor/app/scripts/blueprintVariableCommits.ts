import {isBlueprintValue, isBlueprintValueType, renameVariable, retypeVariable, setVariableDefault, variableNameProblem} from "../../model/blueprints";
import type {BlueprintEditor, BlueprintVariable} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {shownLiteralOf, storedLiteralOf} from "./blueprintLiteralFields";

export const VARIABLE_NAME_KEY = "name";
export const VARIABLE_TYPE_KEY = "type";
export const VARIABLE_DEFAULT_KEY = "default";

export function variableAt(editor: BlueprintEditor, index: number): BlueprintVariable | undefined {
    return editor.document?.variables[index];
}

export function variableCommit(build: BlueprintDetailsBuild, index: number, key: string): FieldValueCommit {
    const editor = build.canvas.editor;
    return async (_before, after, coalesceKey) => {
        const value = after[0], variable = variableAt(editor, index);
        if (variable === undefined) return undefined;
        const name = variable.name;
        if (key === VARIABLE_TYPE_KEY) return typeof value === "string" && isBlueprintValueType(value) && retypeVariable(editor, name, value) ? [value] : undefined;
        if (key === VARIABLE_DEFAULT_KEY) {
            const stored = storedLiteralOf(variable.type, value);
            return stored !== undefined && isBlueprintValue(variable.type, stored) && setVariableDefault(editor, name, stored, coalesceKey) ? [shownLiteralOf(variable.type, stored)] : undefined;
        }
        if (typeof value !== "string" || value === name) return undefined;
        const problem = editor.state === undefined ? undefined : variableNameProblem(editor.state, value, name);
        if (problem !== undefined) build.workspace.notice("warn", problem);
        return problem === undefined && renameVariable(editor, name, value) ? [value] : undefined;
    };
}
