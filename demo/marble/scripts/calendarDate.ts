import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";

const FIRST_MONTH_NUMBER = 1;
const DATE_PART_DIGITS = 2;
const PAD_DIGIT = "0";
const NO_DATE = "";

export class FixedCalendarDate extends Resource {
    public text = NO_DATE;
}

function twoDigits(value: number): string {
    return String(value).padStart(DATE_PART_DIGITS, PAD_DIGIT);
}

function localTodayText(): string {
    const now = new Date();
    return `${now.getFullYear()}-${twoDigits(now.getMonth() + FIRST_MONTH_NUMBER)}-${twoDigits(now.getDate())}`;
}

export function todayTextOf(world: World): string {
    return world.resources.tryGet(FixedCalendarDate)?.text ?? localTodayText();
}
