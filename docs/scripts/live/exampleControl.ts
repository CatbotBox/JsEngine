import type {NumberFieldOptions} from "@jsengine/engine/scene";
import type {SettableValue} from "./liveField";

export interface ControlRange {
    readonly least: number;
    readonly most: number;
    readonly step: number;
}

export interface ControlledNumber {
    readonly key: string;
    readonly isWhole: boolean;
    readonly options: NumberFieldOptions | undefined;
}

const MOST_PER_DEFAULT = 3;
const LEAST_WIDTH = 1;
const LEAST_COUNT = 1;
const WHOLE_STEP = 1;
const STEPS_WANTED = 100;
const ROUND_STEPS = [1, 2, 5, 10];
const TEN = 10;
const MOST_FRACTION_DIGITS = 6;
const WORD_START = /(?=[A-Z])/;
const MEASURE = /per(?:second|minute|hour|tick)|units?$|seconds?$|milliseconds?$|ms$|radians$|degrees$|rad$|deg$|percent$|part$|fraction$|factor$|^\d+$/i;

export function plainWords(name: string): string {
    return name.split(WORD_START).map(word => word.toLowerCase()).join(" ");
}

function roundStep(wanted: number): number {
    const power = TEN ** Math.floor(Math.log10(wanted));
    return Number((ROUND_STEPS.find(step => step * power >= wanted)! * power).toFixed(MOST_FRACTION_DIGITS));
}

function onStep(value: number, step: number): number {
    return Number((Math.round(value / step) * step).toFixed(MOST_FRACTION_DIGITS));
}

export function rangeOf({key, isWhole: isInteger, options = {}}: ControlledNumber, initial: number): ControlRange {
    const {min, max, step: ownStep} = options;
    const isWhole = isInteger || Number.isInteger(initial) && !MEASURE.test(key);
    const reach = Math.max(LEAST_WIDTH, Math.abs(initial) * MOST_PER_DEFAULT);
    const step = ownStep ?? (isWhole ? WHOLE_STEP : roundStep(reach / STEPS_WANTED));
    const least = min ?? (initial < 0 ? -onStep(reach, step) : isWhole && initial >= LEAST_COUNT ? LEAST_COUNT : 0);
    return {least, most: Math.max(least, max ?? onStep(reach, step)), step};
}

export function valueText(value: SettableValue): string {
    return typeof value === "number" ? String(Number(value.toFixed(MOST_FRACTION_DIGITS))) : String(value);
}
