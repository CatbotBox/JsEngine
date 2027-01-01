import {compound, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {ExpressionNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput} from "../blueprintPins";

const LOGIC_CATEGORY = "Logic";
const LEFT_PIN = "a";
const RIGHT_PIN = "b";
const VALUE_PIN = "value";
const RESULT_PIN = "result";
const UNLINKED_AND_INPUT = true;
const UNLINKED_OR_INPUT = false;
const UNLINKED_NOT_INPUT = false;

function binaryNode(name: string, title: string, operator: string, unlinkedInput: boolean): ExpressionNodeDefinition {
    return {
        type: `logic.${name}`,
        title,
        category: LOGIC_CATEGORY,
        kind: "expression",
        settings: NO_SETTINGS,
        pins: () => [dataInput(LEFT_PIN, "boolean", unlinkedInput), dataInput(RIGHT_PIN, "boolean", unlinkedInput), dataOutput(RESULT_PIN, "boolean")],
        emit: context => compound(`${context.operand(LEFT_PIN)} ${operator} ${context.operand(RIGHT_PIN)}`),
    };
}

export const AND_NODE = binaryNode("and", "And", "&&", UNLINKED_AND_INPUT);
export const OR_NODE = binaryNode("or", "Or", "||", UNLINKED_OR_INPUT);

export const NOT_NODE: ExpressionNodeDefinition = {
    type: "logic.not",
    title: "Not",
    category: LOGIC_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [dataInput(VALUE_PIN, "boolean", UNLINKED_NOT_INPUT), dataOutput(RESULT_PIN, "boolean")],
    emit: context => compound(`!${context.operand(VALUE_PIN)}`),
};

export const LOGIC_NODES: readonly ExpressionNodeDefinition[] = [AND_NODE, OR_NODE, NOT_NODE];
