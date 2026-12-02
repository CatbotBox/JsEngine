const DECIMAL_BASE = 10;
const NO_FRACTION = 0;
const FULL_FRACTION = 1;

export const DEFAULT_NUMBER_MAX = 100;

export interface UiNumberLimits {
    min: number;
    max: number;
    step: number;
    decimals: number;
}

export interface UiNumberValue extends UiNumberLimits {
    value: number;
}

export function roundToDecimals(value: number, decimals: number): number {
    const scale = DECIMAL_BASE ** decimals;
    return Math.round(value * scale) / scale;
}

export function clampedNumber(value: number, limits: Readonly<UiNumberLimits>): number {
    return Math.min(limits.max, Math.max(limits.min, roundToDecimals(value, limits.decimals)));
}

export function steppedNumber(value: number, steps: number, limits: Readonly<UiNumberLimits>): number {
    return clampedNumber(value + steps * limits.step, limits);
}

export function snappedNumber(value: number, limits: Readonly<UiNumberLimits>): number {
    const snapped = limits.step > 0 ? limits.min + Math.round((value - limits.min) / limits.step) * limits.step : value;
    return clampedNumber(snapped, limits);
}

export function fractionOfRange(value: number, limits: Readonly<UiNumberLimits>): number {
    const span = limits.max - limits.min;
    if (!(span > 0)) return NO_FRACTION;
    return Math.min(FULL_FRACTION, Math.max(NO_FRACTION, (value - limits.min) / span));
}

export function numberAtFraction(fraction: number, limits: Readonly<UiNumberLimits>): number {
    return snappedNumber(limits.min + fraction * (limits.max - limits.min), limits);
}

export function formattedNumber(value: number, decimals: number): string {
    return value.toFixed(decimals);
}

export function parsedNumber(text: string, limits: Readonly<UiNumberLimits>): number | undefined {
    const trimmed = text.trim();
    const parsed = Number(trimmed);
    if (trimmed.length === 0 || !Number.isFinite(parsed)) return undefined;
    return clampedNumber(parsed, limits);
}
