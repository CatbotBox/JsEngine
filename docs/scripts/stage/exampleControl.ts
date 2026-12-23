import type {ComponentSchema, FieldSchema} from "@jsengine/engine/scene";

export type ControlValue = number | boolean;

export interface ControlRange {
    readonly least: number;
    readonly most: number;
    readonly step: number;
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
const MEASURE = /per(?:second|minute|hour|tick)|units?$|seconds?$|milliseconds?$|ms$|radians$|degrees$|rad$|deg$|percent$|part$|fraction$/i;
const NAME_SEPARATOR = " · ";
const TOGGLE_RANGE: ControlRange = {least: 0, most: 1, step: 1};

export function plainWords(name: string): string {
    return name.split(WORD_START).map(word => word.toLowerCase()).join(" ");
}

export function controlName(component: string): string {
    return component + NAME_SEPARATOR;
}

export function controlLabel(component: string, field: string): string {
    return controlName(component) + plainWords(field);
}

function isMeasure(field: string): boolean {
    return MEASURE.test(field);
}

function roundStep(wanted: number): number {
    const power = TEN ** Math.floor(Math.log10(wanted));
    return ROUND_STEPS.find(step => step * power >= wanted)! * power;
}

function onStep(value: number, step: number): number {
    return Number((Math.round(value / step) * step).toFixed(MOST_FRACTION_DIGITS));
}

export function fieldOfControl(schema: ComponentSchema | undefined, field: string): FieldSchema | undefined {
    const found = schema?.fields.find(({key}) => key === field);
    return found?.kind === "number" || found?.kind === "integer" || found?.kind === "boolean" ? found : undefined;
}

export function rangeOf(field: FieldSchema, initial: ControlValue): ControlRange {
    if (typeof initial === "boolean" || field.kind !== "number" && field.kind !== "integer") return TOGGLE_RANGE;
    const {min, max, step: ownStep} = field.options ?? {};
    const isWhole = field.kind === "integer" || Number.isInteger(initial) && !isMeasure(field.key);
    const reach = Math.max(LEAST_WIDTH, Math.abs(initial) * MOST_PER_DEFAULT);
    const step = ownStep ?? (isWhole ? WHOLE_STEP : roundStep(reach / STEPS_WANTED));
    const least = min ?? (initial < 0 ? -reach : isWhole && initial >= LEAST_COUNT ? LEAST_COUNT : 0);
    return {least, most: Math.max(least, max ?? onStep(reach, step)), step};
}

export function valueOnRange({least, most, step}: ControlRange, value: number): number {
    return Math.max(least, Math.min(most, onStep(value, step)));
}

export function partOfRange({least, most}: ControlRange, value: number): number {
    return most === least ? 0 : Math.max(0, Math.min(1, (value - least) / (most - least)));
}

export function valueText(value: ControlValue): string {
    return typeof value === "boolean" ? value ? "On" : "Off" : String(Number(value.toFixed(MOST_FRACTION_DIGITS)));
}
