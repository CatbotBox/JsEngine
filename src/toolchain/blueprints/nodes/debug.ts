import {dataInput, EXEC_THEN, execInput, execOutput} from "../blueprintPins";
import {ALWAYS_A_SIDE_EFFECT, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementNodeDefinition} from "../blueprintNodeDefinition";

const DEBUG_CATEGORY = "Debug";
const VALUE_PIN = "value";

export const PRINT_NODE: StatementNodeDefinition = {
    type: "debug.print",
    title: "Print",
    category: DEBUG_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    sideEffect: ALWAYS_A_SIDE_EFFECT,
    pins: () => [execInput(), dataInput(VALUE_PIN, "any"), execOutput()],
    emit: context => {
        context.line(`console.log(${context.input(VALUE_PIN).text});`);
        context.exec(EXEC_THEN);
    },
};

export const DEBUG_NODES: readonly StatementNodeDefinition[] = [PRINT_NODE];
