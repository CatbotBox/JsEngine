import {roundToDecimals} from "@jsengine/engine/ui";
import type {UiNumberLimits} from "@jsengine/engine/ui";
import type {NumberFieldDescription} from "../../editorProtocol";
import {baseStepFor, decimalsOfIncrement} from "../../model/scrubMath";

export const NUMBER_DECIMALS = 2;

const INTEGER_DECIMALS = 0;

export function numberLimitsOf(field: NumberFieldDescription): UiNumberLimits {
    const integer = field.kind === "integer";
    const step = baseStepFor(field.options?.step, integer ? "integer" : "number");
    return {
        min: field.options?.min ?? Number.NEGATIVE_INFINITY,
        max: field.options?.max ?? Number.POSITIVE_INFINITY,
        step,
        decimals: integer ? INTEGER_DECIMALS : Math.max(NUMBER_DECIMALS, decimalsOfIncrement(step)),
    };
}

export function isShownRounding(edited: number, shown: number, decimals: number): boolean {
    return edited !== shown && edited === roundToDecimals(shown, decimals);
}
