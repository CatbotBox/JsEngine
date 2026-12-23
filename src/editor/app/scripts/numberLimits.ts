import {roundToDecimals} from "@jsengine/engine/ui";
import type {UiNumberLimits} from "@jsengine/engine/ui";
import type {NumberFieldDescription} from "../../editorProtocol";
import {baseStepFor} from "../../model/scrubMath";

export const NUMBER_DECIMALS = 2;

const INTEGER_DECIMALS = 0;

export function numberLimitsOf(field: NumberFieldDescription): UiNumberLimits {
    const integer = field.kind === "integer";
    const step = baseStepFor(field.options?.step, integer ? "integer" : "number");
    return {
        min: field.options?.min ?? Number.NEGATIVE_INFINITY,
        max: field.options?.max ?? Number.POSITIVE_INFINITY,
        step,
        decimals: integer ? INTEGER_DECIMALS : NUMBER_DECIMALS,
        exact: !integer,
    };
}

export function isShownValue(edited: number, shown: number, limits: UiNumberLimits): boolean {
    return edited === shown || (limits.exact !== true && edited === roundToDecimals(shown, limits.decimals));
}
