import type {BlueprintImport} from "../blueprintCatalog";
import {ACTION_AXIS_OF, ACTION_HELD_OF, ACTION_INPUT, ACTION_VALUE_OF, READONLY_ACTION_INPUT_TYPE} from "../blueprintEngineNames";
import {atomic} from "../blueprintNodeDefinition";
import type {ExpressionContext, ExpressionNodeDefinition} from "../blueprintNodeDefinition";
import {dataOutput, optionalInput} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";

const INPUT_CATEGORY = "Input";
const ENTITY_PIN = "entity";
const ACTION_SETTING = "action";
const POSITIVE_SETTING = "positive";
const NEGATIVE_SETTING = "negative";
const HELD_PIN = "held";
const VALUE_PIN = "value";
const AXIS_PIN = "axis";
const ARGUMENT_SEPARATOR = ", ";

function actionInputText(context: ExpressionContext): string {
    const owner = context.componentOwner(ACTION_INPUT);
    if (context.isGiven(ENTITY_PIN)) return `${context.lookup(owner)}.tryGetComponent(${context.input(ENTITY_PIN).text}, ${context.readOnly()})`;
    return context.readOwnComponent(owner, context.type(READONLY_ACTION_INPUT_TYPE)).text;
}

function actionInputPins(output: BlueprintPin): readonly BlueprintPin[] {
    return [optionalInput(ENTITY_PIN, "entity"), output];
}

function singleActionNode(name: string, title: string, output: BlueprintPin, reader: BlueprintImport): ExpressionNodeDefinition {
    return {
        type: `input.${name}`,
        title,
        category: INPUT_CATEGORY,
        kind: "expression",
        settings: [ACTION_SETTING],
        pins: setup => setup.action(ACTION_SETTING) === undefined ? undefined : actionInputPins(output),
        emit: context => {
            const action = context.actionReference(context.settings.action(ACTION_SETTING));
            return atomic(`${context.value(reader)}(${actionInputText(context)}${ARGUMENT_SEPARATOR}${action})`);
        },
    };
}

export const ACTION_INPUT_HELD_NODE = singleActionNode("actionInputHeld", "Action Input Held", dataOutput(HELD_PIN, "boolean"), ACTION_HELD_OF);
export const ACTION_INPUT_VALUE_NODE = singleActionNode("actionInputValue", "Action Input Value", dataOutput(VALUE_PIN, "number"), ACTION_VALUE_OF);

export const ACTION_INPUT_AXIS_NODE: ExpressionNodeDefinition = {
    type: "input.actionInputAxis",
    title: "Action Input Axis",
    category: INPUT_CATEGORY,
    kind: "expression",
    settings: [POSITIVE_SETTING, NEGATIVE_SETTING],
    pins: setup => {
        const positive = setup.action(POSITIVE_SETTING), negative = setup.action(NEGATIVE_SETTING);
        return positive === undefined || negative === undefined ? undefined : actionInputPins(dataOutput(AXIS_PIN, "number"));
    },
    emit: context => {
        const positive = context.actionReference(context.settings.action(POSITIVE_SETTING));
        const negative = context.actionReference(context.settings.action(NEGATIVE_SETTING));
        return atomic(`${context.value(ACTION_AXIS_OF)}(${[actionInputText(context), positive, negative].join(ARGUMENT_SEPARATOR)})`);
    },
};

export const ACTION_INPUT_NODES: readonly ExpressionNodeDefinition[] = [ACTION_INPUT_HELD_NODE, ACTION_INPUT_VALUE_NODE, ACTION_INPUT_AXIS_NODE];
