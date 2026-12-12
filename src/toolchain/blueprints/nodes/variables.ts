import type {ExpressionNodeDefinition, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {emitSet, readPins, writePins} from "./fields";

const VARIABLES_CATEGORY = "Variables";
const VARIABLE_SETTING = "variable";
const VARIABLE_SETTINGS: readonly string[] = [VARIABLE_SETTING];

export const VARIABLE_GET_NODE: ExpressionNodeDefinition = {
    type: "variable.get",
    title: "Get Variable",
    category: VARIABLES_CATEGORY,
    kind: "expression",
    settings: VARIABLE_SETTINGS,
    pins: setup => readPins(setup.variable(VARIABLE_SETTING)),
    emit: context => context.readField(context.settings.variable(VARIABLE_SETTING)),
};

export const VARIABLE_SET_NODE: StatementNodeDefinition = {
    type: "variable.set",
    title: "Set Variable",
    category: VARIABLES_CATEGORY,
    kind: "statement",
    settings: VARIABLE_SETTINGS,
    pins: setup => writePins(setup.variable(VARIABLE_SETTING)),
    emit: context => emitSet(context, context.settings.variable(VARIABLE_SETTING)),
};

export const VARIABLE_NODES: readonly (ExpressionNodeDefinition | StatementNodeDefinition)[] = [VARIABLE_GET_NODE, VARIABLE_SET_NODE];
