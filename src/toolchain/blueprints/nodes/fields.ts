import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {VALUE_CHANGE, VEC, VEC_CHANGE} from "../blueprintEngineNames";
import {identifierFrom, lowerFirst, upperFirst} from "../blueprintNames";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";
import type {BlueprintFieldReference, EventNodeDefinition, ExpressionNodeDefinition, FieldUse, ModuleContext, StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";

export type FieldChange = (context: ModuleContext, type: BlueprintValueType, target: string, value: string) => string;

const FIELDS_CATEGORY = "Fields";
const EVENTS_CATEGORY = "Events";
const CHANGE_SUFFIX = "Change";
const CHANGED_SUFFIX = "Changed";
const RESOURCE_CHANGED_DESCRIPTION = "Runs in a tick that finds another value than the tick before, and in the first tick the graph runs. An entity that comes later reads the value in Begin.";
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
            context.line(changeText(context, field.type, context.changedResource(field), context.input(VALUE_PIN).text));
            context.exec(EXEC_THEN);
        },
    };
}

export const RESOURCE_SET_NODE = changeResourceNode("resource.set", "Set Resource Field", "resourceWrite", assignmentText);
export const RESOURCE_ADD_NODE = changeResourceNode("resource.add", "Add To Resource Field", "resourceAdd", additionText);

export const RESOURCE_CHANGED_NODE: EventNodeDefinition = {
    type: "resource.changed",
    title: "Resource Changed",
    category: EVENTS_CATEGORY,
    description: RESOURCE_CHANGED_DESCRIPTION,
    kind: "event",
    pass: "update",
    settings: FIELD_SETTINGS,
    frameOnly: "valueChanges",
    pins: setup => setup.field(FIELD_SETTING, "resource") === undefined ? undefined : [execOutput()],
    emit: context => {
        const field = context.settings.field(FIELD_SETTING), name = identifierFrom(`${lowerFirst(field.owner.name)}${upperFirst(field.key)}`);
        const change = context.systemMember(`${name}${CHANGE_SUFFIX}`, `new ${context.value(isVector(field.type) ? VEC_CHANGE : VALUE_CHANGE)}()`);
        return {kind: "flag", state: context.frameValue(`${name}${CHANGED_SUFFIX}`, "boolean", `${change}.sees(${context.readResource(field).text})`)};
    },
};

export const FIELD_NODES: readonly (EventNodeDefinition | ExpressionNodeDefinition | StatementNodeDefinition)[] = [FIELD_GET_NODE, FIELD_SET_NODE, FIELD_ADD_NODE, RESOURCE_GET_NODE, RESOURCE_SET_NODE, RESOURCE_ADD_NODE, RESOURCE_CHANGED_NODE];
