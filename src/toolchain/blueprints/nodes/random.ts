import type {BlueprintValueType} from "../../../engine/blueprints/blueprintValues";
import {fnv1a32} from "../../../engine/network/fnv1a32";
import type {BlueprintImport} from "../blueprintCatalog";
import {PREDICTED_RANDOM_FRACTION, RANDOM_INTEGER_IN, RANDOM_NUMBER_IN, RANDOM_RESOURCE} from "../blueprintEngineNames";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {ExpressionContext, ExpressionNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput} from "../blueprintPins";

const MATH_CATEGORY = "Math";
const MIN_PIN = "min";
const MAX_PIN = "max";
const VALUE_PIN = "value";
const DEFAULT_MIN = 0;
const DEFAULT_MAX = 1;
const RANDOM_KEY_HINT = "RANDOM_KEY";
const KEY_SEPARATOR = ".";
const ARGUMENT_SEPARATOR = ", ";
const TEXT_BYTES = new TextEncoder();

export function randomKeyOf(componentName: string, nodeId: string): number {
    return fnv1a32(TEXT_BYTES.encode(`${componentName}${KEY_SEPARATOR}${nodeId}`));
}

function fractionText(context: ExpressionContext): string {
    if (!context.predicted) return `${context.world}.resources.getOrCreate(${context.value(RANDOM_RESOURCE)}).next()`;
    const key = context.scratch(RANDOM_KEY_HINT, String(randomKeyOf(context.ownComponent(), context.nodeId)));
    return `${context.value(PREDICTED_RANDOM_FRACTION)}(${[`${context.predictionTick()}.tick`, context.world, context.selfEntity(), key].join(ARGUMENT_SEPARATOR)})`;
}

function randomNode(name: string, title: string, type: BlueprintValueType, within: BlueprintImport): ExpressionNodeDefinition {
    return {
        type: `math.${name}`,
        title,
        category: MATH_CATEGORY,
        kind: "expression",
        settings: NO_SETTINGS,
        pins: () => [dataInput(MIN_PIN, type, DEFAULT_MIN), dataInput(MAX_PIN, type, DEFAULT_MAX), dataOutput(VALUE_PIN, type)],
        emit: context => atomic(`${context.value(within)}(${[fractionText(context), context.input(MIN_PIN).text, context.input(MAX_PIN).text].join(ARGUMENT_SEPARATOR)})`),
    };
}

export const RANDOM_NUMBER_NODE = randomNode("randomNumber", "Random Number", "number", RANDOM_NUMBER_IN);
export const RANDOM_INTEGER_NODE = randomNode("randomInteger", "Random Integer", "integer", RANDOM_INTEGER_IN);

export const RANDOM_NODES: readonly ExpressionNodeDefinition[] = [RANDOM_NUMBER_NODE, RANDOM_INTEGER_NODE];
