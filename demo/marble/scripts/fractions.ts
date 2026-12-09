const NONE = 0;
const WHOLE = 1;

export function fractionBetween(value: number, low: number, high: number): number {
    return Math.max(NONE, Math.min(WHOLE, (value - low) / (high - low)));
}

const PERCENT_PER_WHOLE = 100;

export function fractionOfPercent(percent: number): number {
    return percent / PERCENT_PER_WHOLE;
}
