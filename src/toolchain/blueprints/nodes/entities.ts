import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {TRY_GET_COMPONENT_FOR_WRITE} from "../blueprintEngineNames";
import {identifierFrom, lowerFirst, propertyAccess} from "../blueprintNames";
import {atomic, compound, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {BlueprintFieldReference, ExpressionNodeDefinition, FieldUse, ModuleContext, StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput} from "../blueprintPins";
import {additionText, assignmentText, VALUE_PIN} from "./fields";

type FieldAssignment = (context: ModuleContext, type: BlueprintValueType, target: string, value: string) => string;

const ENTITIES_CATEGORY = "Entities";
const ENTITY_PIN = "entity";
const FIELD_SETTING = "field";
const COMPONENT_SETTING = "component";
const FIELD_SETTINGS: readonly string[] = [FIELD_SETTING];

function emitEntityWrite(context: StatementContext, field: BlueprintFieldReference, assignment: FieldAssignment): void {
    const target = context.local(identifierFrom(lowerFirst(field.owner.name)));
    context.line(`const ${target} = ${context.value(TRY_GET_COMPONENT_FOR_WRITE)}(${context.lookup(field.owner)}, ${context.input(ENTITY_PIN).text});`);
    context.line(`if (${target} !== undefined) ${assignment(context, field.type, propertyAccess(target, field.key), context.input(VALUE_PIN).text)}`);
    context.exec(EXEC_THEN);
}

function writeNode(type: string, title: string, use: FieldUse, assignment: FieldAssignment): StatementNodeDefinition {
    return {
        type,
        title,
        category: ENTITIES_CATEGORY,
        kind: "statement",
        settings: FIELD_SETTINGS,
        pins: setup => {
            const field = setup.field(FIELD_SETTING, use);
            return field === undefined ? undefined : [execInput(), dataInput(ENTITY_PIN, "entity"), dataInput(VALUE_PIN, field.type), execOutput()];
        },
        emit: context => emitEntityWrite(context, context.settings.field(FIELD_SETTING), assignment),
    };
}

export const SELF_NODE: ExpressionNodeDefinition = {
    type: "entity.self",
    title: "Self",
    category: ENTITIES_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [dataOutput(ENTITY_PIN, "entity")],
    emit: context => atomic(context.selfEntity()),
};

export const ENTITY_GET_NODE: ExpressionNodeDefinition = {
    type: "entity.getField",
    title: "Get Entity Field",
    category: ENTITIES_CATEGORY,
    kind: "expression",
    settings: FIELD_SETTINGS,
    pins: setup => {
        const field = setup.field(FIELD_SETTING, "entityRead");
        return field === undefined ? undefined : [dataInput(ENTITY_PIN, "entity"), dataOutput(VALUE_PIN, field.type)];
    },
    emit: context => context.readEntityField(context.settings.field(FIELD_SETTING), context.input(ENTITY_PIN).text),
};

export const ENTITY_SET_NODE = writeNode("entity.setField", "Set Entity Field", "entityWrite", assignmentText);
export const ENTITY_ADD_NODE = writeNode("entity.addToField", "Add To Entity Field", "entityAdd", additionText);

export const HAS_COMPONENT_NODE: ExpressionNodeDefinition = {
    type: "entity.hasComponent",
    title: "Has Component",
    category: ENTITIES_CATEGORY,
    kind: "expression",
    settings: [COMPONENT_SETTING],
    pins: setup => setup.component(COMPONENT_SETTING) === undefined ? undefined : [dataInput(ENTITY_PIN, "entity"), dataOutput(VALUE_PIN, "boolean")],
    emit: context => {
        const lookup = context.lookup(context.settings.component(COMPONENT_SETTING));
        return compound(`${lookup}.tryGetComponent(${context.input(ENTITY_PIN).text}, ${context.readOnly()}) !== undefined`);
    },
};

export const ENTITY_NODES: readonly (ExpressionNodeDefinition | StatementNodeDefinition)[] = [SELF_NODE, ENTITY_GET_NODE, ENTITY_SET_NODE, ENTITY_ADD_NODE, HAS_COMPONENT_NODE];
