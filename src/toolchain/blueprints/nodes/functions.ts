import type {BlueprintParameter} from "../../../engine/blueprints/blueprintDocument";
import {FUNCTION_CALL_NODE_TYPE, FUNCTION_ENTRY_NODE_TYPE, FUNCTION_RETURN_NODE_TYPE, FUNCTION_SETTING} from "../blueprintInteropNames";
import {propertyAccess} from "../blueprintNames";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";
import {ARGUMENT_SEPARATOR, FUNCTIONS_CATEGORY, RESULT_SUFFIX, SCRIPT_CALL_NODE} from "./scriptCalls";

function inputsOf(parameters: readonly BlueprintParameter[]): BlueprintPin[] {
    return parameters.map(parameter => dataInput(parameter.name, parameter.type));
}

function outputsOf(parameters: readonly BlueprintParameter[]): BlueprintPin[] {
    return parameters.map(parameter => dataOutput(parameter.name, parameter.type));
}

export const FUNCTION_ENTRY_NODE: StatementNodeDefinition = {
    type: FUNCTION_ENTRY_NODE_TYPE,
    title: "Function Entry",
    category: FUNCTIONS_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    pins: setup => {
        const inputs = setup.functionInputs();
        return inputs === undefined ? undefined : [execOutput(), ...outputsOf(inputs)];
    },
    emit: context => context.exec(EXEC_THEN),
};

export const FUNCTION_RETURN_NODE: StatementNodeDefinition = {
    type: FUNCTION_RETURN_NODE_TYPE,
    title: "Return",
    category: FUNCTIONS_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    pins: setup => {
        const outputs = setup.functionOutputs();
        return outputs === undefined ? undefined : [execInput(), ...inputsOf(outputs)];
    },
    emit: context => context.returnFromFunction(),
};

export const FUNCTION_CALL_NODE: StatementNodeDefinition = {
    type: FUNCTION_CALL_NODE_TYPE,
    title: "Call",
    category: FUNCTIONS_CATEGORY,
    kind: "statement",
    settings: [FUNCTION_SETTING],
    pins: setup => {
        const called = setup.graphFunction(FUNCTION_SETTING);
        return called === undefined ? undefined : [execInput(), ...inputsOf(called.inputs), execOutput(), ...outputsOf(called.outputs)];
    },
    emit: context => {
        const called = context.settings.graphFunction(FUNCTION_SETTING);
        context.callsFunction(called.name);
        const values = called.inputs.map(input => context.input(input.name).text);
        const call = `${called.name}(${[context.world, context.selfEntity(), ...values].join(ARGUMENT_SEPARATOR)})`;
        const read = called.outputs.filter(output => context.isRead(output.name));
        if (read.length === 0) {
            context.line(`${call};`);
        } else {
            const result = context.local(`${called.name}${RESULT_SUFFIX}`);
            context.line(`const ${result} = ${call};`);
            const single = called.outputs.length === 1;
            for (const output of read) context.give(output.name, atomic(single ? result : propertyAccess(result, output.name)));
        }
        context.exec(EXEC_THEN);
    },
};

export const FUNCTION_NODES: readonly StatementNodeDefinition[] = [SCRIPT_CALL_NODE, FUNCTION_ENTRY_NODE, FUNCTION_RETURN_NODE, FUNCTION_CALL_NODE];
