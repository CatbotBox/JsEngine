import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {VEC} from "../blueprintEngineNames";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";
import type {BlueprintFieldReference, ExpressionNodeDefinition, FieldUse, ModuleContext, StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";

export type FieldChange = (context: ModuleContext, type: BlueprintValueType, target: string, value: string) => string;

const FIELDS_CATEGORY = "Fields";
const FIELD_SETTING = "field";
const FIELD_SETTINGS: readonly string[] = [FIELD_SETTING];
export const VALUE_PIN = "value";

function isVector(type: BlueprintValueType): boolean {
    return type === "vec2" || type === "vec3";
}

export function assignmentText(context: ModuleContext, type: BlueprintValueType, target: string, value: string): string {
    return isVector(type) ? `${context.value(VEC)}.copy(${target}, ${value});` : `${target} = ${value};`;
}

export function additionText(context: ModuleContext, type: BlueprintValueType, target: string, value: string): string {
    return isVector(type) ? `${context.value(VEC)}.addInto(${target}, ${target}, ${value});` : `${target} += ${value};`;
}

export function emitSet(context: StatementContext, field: BlueprintFieldReference): void {
    context.writeOwnField(field, target => assignmentText(context, field.type, target, context.input(VALUE_PIN).text));
    context.exec(EXEC_THEN);
}

function emitAdd(context: StatementContext, field: BlueprintFieldReference): void {
    context.writeOwnField(field, target => additionText(context, field.type, target, context.input(VALUE_PIN).text));
    context.exec(EXEC_THEN);
}

export function writePins(field: BlueprintFieldReference | undefined): readonly BlueprintPin[] | undefined {
    return field === undefined ? undefined : [execInput(), dataInput(VALUE_PIN, field.type), execOutput()];
}

export function readPins(field: BlueprintFieldReference | undefined): readonly BlueprintPin[] | undefined {
    return field === undefined ? undefined : [dataOutput(VALUE_PIN, field.type)];
}

function readNode(type: string, title: string, use: FieldUse): ExpressionNodeDefinition {
    return {
        type,
        title,
        category: FIELDS_CATEGORY,
        kind: "expression",
        settings: FIELD_SETTINGS,
        pins: setup => readPins(setup.field(FIELD_SETTING, use)),
        emit: context => context.readField(context.settings.field(FIELD_SETTING)),
    };
}

export const FIELD_GET_NODE = readNode("field.get", "Get Field", "read");
export const RESOURCE_GET_NODE = readNode("resource.get", "Get Resource Field", "resource");

export const FIELD_SET_NODE: StatementNodeDefinition = {
    type: "field.set",
    title: "Set Field",
    category: FIELDS_CATEGORY,
    kind: "statement",
    settings: FIELD_SETTINGS,
    pins: setup => writePins(setup.field(FIELD_SETTING, "write")),
    emit: context => emitSet(context, context.settings.field(FIELD_SETTING)),
};

export const FIELD_ADD_NODE: StatementNodeDefinition = {
    type: "field.add",
    title: "Add To Field",
    category: FIELDS_CATEGORY,
    kind: "statement",
    settings: FIELD_SETTINGS,
    pins: setup => writePins(setup.field(FIELD_SETTING, "add")),
    emit: context => emitAdd(context, context.settings.field(FIELD_SETTING)),
};

function changeResourceNode(type: string, title: string, use: FieldUse, changeText: FieldChange): StatementNodeDefinition {
    return {
        type,
        title,
        category: FIELDS_CATEGORY,
        kind: "statement",
        settings: FIELD_SETTINGS,
        frameOnly: "sharedValues",
        pins: setup => writePins(setup.field(FIELD_SETTING, use)),
        emit: context => {
            const field = context.settings.field(FIELD_SETTING);
            context.line(changeText(context, field.type, context.readField(field).text, context.input(VALUE_PIN).text));
            context.exec(EXEC_THEN);
        },
    };
}

export const RESOURCE_SET_NODE = changeResourceNode("resource.set", "Set Resource Field", "resourceWrite", assignmentText);
export const RESOURCE_ADD_NODE = changeResourceNode("resource.add", "Add To Resource Field", "resourceAdd", additionText);

export const FIELD_NODES: readonly (ExpressionNodeDefinition | StatementNodeDefinition)[] = [FIELD_GET_NODE, FIELD_SET_NODE, FIELD_ADD_NODE, RESOURCE_GET_NODE, RESOURCE_SET_NODE, RESOURCE_ADD_NODE];
