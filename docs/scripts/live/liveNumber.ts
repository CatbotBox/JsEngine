import type {NumberFieldOptions} from "@jsengine/engine/scene";
import type {SettableValue} from "./liveField";

export interface NumberSteps {
    readonly step: number;
    readonly isWhole: boolean;
}

export interface ChangeableNumber {
    readonly key: string;
    readonly isWhole: boolean;
    readonly options: NumberFieldOptions | undefined;
}

const REACH_PER_START = 3;
const LEAST_REACH = 1;
const WHOLE_STEP = 1;
const STEPS_IN_REACH = 100;
const ROUND_STEPS = [1, 2, 5, 10];
const TEN = 10;
const MOST_FRACTION_DIGITS = 6;
const LEAST_WRITTEN_OUT = 1e-6;
const LONGEST_WRITTEN_OUT = 12;
const DIGITS_OF_LONG_NUMBER = 6;
const MEASURE = /per(?:second|minute|hour|tick)|units?$|seconds?$|milliseconds?$|ms$|radians$|degrees$|rad$|deg$|percent$|part$|fraction$|factor$|^\d+$/i;

function roundStep(wanted: number): number {
    const power = TEN ** Math.floor(Math.log10(wanted));
    return Number((ROUND_STEPS.find(step => step * power >= wanted)! * power).toFixed(MOST_FRACTION_DIGITS));
}

export function numberStepsOf({key, isWhole: isInteger, options}: ChangeableNumber, start: number): NumberSteps {
    const isWhole = isInteger || Number.isInteger(start) && !MEASURE.test(key);
    const reach = Math.max(LEAST_REACH, Math.abs(start) * REACH_PER_START);
    return {isWhole, step: options?.step ?? (isWhole ? WHOLE_STEP : roundStep(reach / STEPS_IN_REACH))};
}

function numberText(value: number): string {
    const text = String(Number(value.toFixed(MOST_FRACTION_DIGITS))), isTiny = value !== 0 && Math.abs(value) < LEAST_WRITTEN_OUT;
    return isTiny || text.length > LONGEST_WRITTEN_OUT ? Number(value.toPrecision(DIGITS_OF_LONG_NUMBER)).toExponential() : text;
}

export function valueText(value: SettableValue): string {
    return typeof value === "number" ? numberText(value) : String(value);
}
