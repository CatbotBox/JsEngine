const FIRST_MONTH_NUMBER = 1;
const DATE_PART_DIGITS = 2;
const PAD_DIGIT = "0";

function twoDigits(value: number): string {
    return String(value).padStart(DATE_PART_DIGITS, PAD_DIGIT);
}

export function todayText(): string {
    const now = new Date();
    return `${now.getFullYear()}-${twoDigits(now.getMonth() + FIRST_MONTH_NUMBER)}-${twoDigits(now.getDate())}`;
}
