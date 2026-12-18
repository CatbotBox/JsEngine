import {dataInput, execInput, execOutput} from "../blueprintPins";
import {NO_SETTINGS} from "../blueprintNodeDefinition";
import type {CountRange, StatementNodeDefinition} from "../blueprintNodeDefinition";

const FLOW_CATEGORY = "Flow";
const COUNT_SETTING = "count";
const SEQUENCE_OUTPUT_PREFIX = "then";
const SEQUENCE_OUTPUTS: CountRange = {fallback: 2, min: 1, max: 16};
const CONDITION_PIN = "condition";
const TRUE_PIN = "true";
const FALSE_PIN = "false";

function sequenceOutput(index: number): string {
    return `${SEQUENCE_OUTPUT_PREFIX}${index}`;
}

export const SEQUENCE_NODE: StatementNodeDefinition = {
    type: "flow.sequence",
    title: "Sequence",
    category: FLOW_CATEGORY,
    kind: "statement",
    settings: [COUNT_SETTING],
    pins: setup => {
        const count = setup.count(COUNT_SETTING, SEQUENCE_OUTPUTS);
        if (count === undefined) return undefined;
        return [execInput(), ...Array.from({length: count}, (_, index) => execOutput(sequenceOutput(index)))];
    },
    emit: context => {
        const count = context.settings.count(COUNT_SETTING);
        for (let index = 0; index < count; index++) context.exec(sequenceOutput(index));
    },
};

export const BRANCH_NODE: StatementNodeDefinition = {
    type: "flow.branch",
    title: "Branch",
    category: FLOW_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    pins: () => [execInput(), dataInput(CONDITION_PIN, "boolean"), execOutput(TRUE_PIN), execOutput(FALSE_PIN)],
    emit: context => {
        const whenTrue = context.isLinked(TRUE_PIN), whenFalse = context.isLinked(FALSE_PIN);
        if (!whenTrue && !whenFalse) return;
        const condition = whenTrue ? context.input(CONDITION_PIN).text : `!${context.operand(CONDITION_PIN)}`;
        context.line(`if (${condition}) {`);
        context.indented(() => context.exec(whenTrue ? TRUE_PIN : FALSE_PIN));
        if (whenTrue && whenFalse) {
            context.line("} else {");
            context.indented(() => context.exec(FALSE_PIN));
        }
        context.line("}");
    },
};

export const FLOW_NODES: readonly StatementNodeDefinition[] = [SEQUENCE_NODE, BRANCH_NODE];
