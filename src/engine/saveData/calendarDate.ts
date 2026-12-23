import {Resource} from "../core/resource";
import type {World} from "../core/world";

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

export function todayText(world: World): string {
    const now = new Date();
    return world.resources.tryGet(FixedCalendarDate)?.text ?? `${now.getFullYear()}-${twoDigits(now.getMonth() + FIRST_MONTH_NUMBER)}-${twoDigits(now.getDate())}`;
}
