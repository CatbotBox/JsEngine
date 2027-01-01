import {atomic} from "../blueprintNodeDefinition";
import type {CountRange, ExpressionNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput} from "../blueprintPins";

const TEXT_CATEGORY = "Text";
const COUNT_SETTING = "count";
const PART_PIN_PREFIX = "part";
const TEXT_PIN = "text";
const NO_TEXT = "";
const PART_COUNTS: CountRange = {fallback: 2, min: 2, max: 16};

function partPins(count: number): string[] {
    return Array.from({length: count}, (_, index) => `${PART_PIN_PREFIX}${index}`);
}

export const JOIN_TEXT_NODE: ExpressionNodeDefinition = {
    type: "text.join",
    title: "Join Text",
    category: TEXT_CATEGORY,
    kind: "expression",
    settings: [COUNT_SETTING],
    pins: setup => {
        const count = setup.count(COUNT_SETTING, PART_COUNTS);
        return count === undefined ? undefined : [...partPins(count).map(pin => dataInput(pin, "any", NO_TEXT)), dataOutput(TEXT_PIN, "string")];
    },
    emit: context => {
        const parts = partPins(context.settings.count(COUNT_SETTING)).map(pin => `\${${context.input(pin).text}}`);
        return atomic(`\`${parts.join(NO_TEXT)}\``);
    },
};

export const TEXT_NODES: readonly ExpressionNodeDefinition[] = [JOIN_TEXT_NODE];
