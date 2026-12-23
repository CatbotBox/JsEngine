import {roundToDecimals} from "@jsengine/engine/ui";
import type {UiNumberLimits} from "@jsengine/engine/ui";
import type {NumberFieldDescription} from "../../editorProtocol";

export const NUMBER_DECIMALS = 2;

const INTEGER_DECIMALS = 0;
const INTEGER_STEP = 1;
const NUMBER_STEP = 0.1;

function isUsableStep(step: number | undefined): step is number {
    return step !== undefined && step > 0 && Number.isFinite(step);
}

export function numberLimitsOf(field: NumberFieldDescription): UiNumberLimits {
    const integer = field.kind === "integer";
    const chosenStep = field.options?.step;
    return {
        min: field.options?.min ?? Number.NEGATIVE_INFINITY,
        max: field.options?.max ?? Number.POSITIVE_INFINITY,
        step: isUsableStep(chosenStep) ? chosenStep : integer ? INTEGER_STEP : NUMBER_STEP,
        decimals: integer ? INTEGER_DECIMALS : NUMBER_DECIMALS,
        exact: !integer,
    };
}

export function isShownValue(edited: number, shown: number, limits: UiNumberLimits): boolean {
    return edited === shown || (limits.exact !== true && edited === roundToDecimals(shown, limits.decimals));
}
