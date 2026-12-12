import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {dataInput, dataOutput} from "../blueprintPins";
import {compound, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {ExpressionNodeDefinition} from "../blueprintNodeDefinition";

const MATH_CATEGORY = "Math";
const LEFT_PIN = "a";
const RIGHT_PIN = "b";
const VALUE_PIN = "value";
export const RESULT_PIN = "result";
const NO_AMOUNT = 0;
const UNIT_DIVISOR = 1;

function binaryNode(name: string, title: string, operator: string, resultType: BlueprintValueType, rightFallback: number = NO_AMOUNT): ExpressionNodeDefinition {
    return {
        type: `math.${name}`,
        title,
        category: MATH_CATEGORY,
        kind: "expression",
        settings: NO_SETTINGS,
        pins: () => [dataInput(LEFT_PIN, "number", NO_AMOUNT), dataInput(RIGHT_PIN, "number", rightFallback), dataOutput(RESULT_PIN, resultType)],
        emit: context => compound(`${context.operand(LEFT_PIN)} ${operator} ${context.operand(RIGHT_PIN)}`),
    };
}

export const ADD_NODE = binaryNode("add", "Add", "+", "number");
export const SUBTRACT_NODE = binaryNode("subtract", "Subtract", "-", "number");
export const MULTIPLY_NODE = binaryNode("multiply", "Multiply", "*", "number");
export const DIVIDE_NODE = binaryNode("divide", "Divide", "/", "number", UNIT_DIVISOR);

export const NEGATE_NODE: ExpressionNodeDefinition = {
    type: "math.negate",
    title: "Negate",
    category: MATH_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [dataInput(VALUE_PIN, "number", NO_AMOUNT), dataOutput(RESULT_PIN, "number")],
    emit: context => compound(`-${context.operand(VALUE_PIN)}`),
};

export const EQUAL_NODE = binaryNode("equal", "=", "===", "boolean");
export const NOT_EQUAL_NODE = binaryNode("notEqual", "≠", "!==", "boolean");
export const LESS_NODE = binaryNode("less", "<", "<", "boolean");
export const LESS_OR_EQUAL_NODE = binaryNode("lessOrEqual", "≤", "<=", "boolean");
export const GREATER_NODE = binaryNode("greater", ">", ">", "boolean");
export const GREATER_OR_EQUAL_NODE = binaryNode("greaterOrEqual", "≥", ">=", "boolean");

export const MATH_NODES: readonly ExpressionNodeDefinition[] = [
    ADD_NODE,
    SUBTRACT_NODE,
    MULTIPLY_NODE,
    DIVIDE_NODE,
    NEGATE_NODE,
    EQUAL_NODE,
    NOT_EQUAL_NODE,
    LESS_NODE,
    LESS_OR_EQUAL_NODE,
    GREATER_NODE,
    GREATER_OR_EQUAL_NODE,
];
