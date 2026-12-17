import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {FUNCTION_SIDES, functionNameProblem, functionParameterList, removeFunction, renameFunction, setFunctionExported} from "../../model/blueprints";
import type {BlueprintEditor, BlueprintFunction, BlueprintFunctionSide} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {detailsButton, detailsLine} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildParameters} from "./blueprintParameterDetails";

interface SideTexts {
    readonly heading: string;
    readonly add: string;
}

export const FUNCTION_HEADING = "Function";
export const FUNCTION_TYPE_NAME = "blueprint.function";
export const FUNCTION_NAME_KEY = "name";
export const FUNCTION_EXPORTED_KEY = "exported";
export const REMOVE_FUNCTION_TEXT = "Remove Function";
export const FUNCTION_SIDE_TEXTS: Readonly<Record<BlueprintFunctionSide, SideTexts>> = {
    inputs: {heading: "Inputs", add: "Add Input"},
    outputs: {heading: "Outputs", add: "Add Output"},
};

const NAME_FIELD: EditorFieldDescription = {key: FUNCTION_NAME_KEY, kind: "string", nullable: false};
const EXPORTED_FIELD: EditorFieldDescription = {key: FUNCTION_EXPORTED_KEY, kind: "boolean"};

export function functionDetailsKey(index: number, graphFunction: BlueprintFunction): string {
    return JSON.stringify([index, graphFunction.inputs.length, graphFunction.outputs.length]);
}

function functionAt(editor: BlueprintEditor, index: number): BlueprintFunction | undefined {
    return editor.fileDocument?.functions[index];
}

function functionCommit(build: BlueprintDetailsBuild, index: number, key: string): FieldValueCommit {
    const editor = build.canvas.editor;
    return async (_before, after) => {
        const value = after[0], state = editor.fileState, current = functionAt(editor, index);
        if (state === undefined || current === undefined) return undefined;
        if (key === FUNCTION_EXPORTED_KEY) return typeof value === "boolean" && setFunctionExported(editor, current.name, value) ? [value] : undefined;
        if (typeof value !== "string" || value === current.name) return undefined;
        const problem = functionNameProblem(state, value, current.name);
        if (problem !== undefined) build.workspace.notice("warn", problem);
        return problem === undefined && renameFunction(editor, current.name, value) ? [value] : undefined;
    };
}

export function buildFunctionDetails(build: BlueprintDetailsBuild, root: Entity, index: number, graphFunction: BlueprintFunction): Entity[] {
    const {look, canvas, builder, form} = build, editor = canvas.editor;
    const parts = [detailsLine(build, root, "functionHeading", FUNCTION_HEADING, look.note)];
    parts.push(...builder.rows(root, FUNCTION_TYPE_NAME, {
        typeName: FUNCTION_TYPE_NAME,
        fields: [NAME_FIELD, EXPORTED_FIELD],
        valuesOf: key => [key === FUNCTION_NAME_KEY ? graphFunction.name : graphFunction.exported],
        commitOf: field => functionCommit(build, index, field.key),
    }));
    build.refreshers.push(() => {
        const current = functionAt(editor, index) ?? graphFunction;
        form.show(FUNCTION_TYPE_NAME, FUNCTION_NAME_KEY, [current.name]);
        form.show(FUNCTION_TYPE_NAME, FUNCTION_EXPORTED_KEY, [current.exported]);
    });
    for (const side of FUNCTION_SIDES) {
        const texts = FUNCTION_SIDE_TEXTS[side];
        const listOf = () => {
            const current = functionAt(editor, index);
            return current === undefined ? undefined : functionParameterList(current.name, side);
        };
        parts.push(...buildParameters(build, root, {name: `${FUNCTION_TYPE_NAME}.${side}`, heading: texts.heading, addText: texts.add, parameters: graphFunction[side], listOf}));
    }
    parts.push(detailsButton(build, root, "removeFunction", REMOVE_FUNCTION_TEXT, () => {
        const current = functionAt(editor, index);
        if (current !== undefined) removeFunction(editor, current.name);
    }));
    return parts;
}
