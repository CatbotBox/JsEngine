const DECIMAL_BASE = 10;
const NO_FRACTION = 0;
const FULL_FRACTION = 1;
const NO_DECIMALS = 0;
const NO_EXPONENT = "0";
const MAX_FIXED_DECIMALS = 100;
const POSITIVE_ZERO = 0;

export const DEFAULT_NUMBER_MAX = 100;

export interface UiNumberLimits {
    min: number;
    max: number;
    step: number;
    decimals: number;
    exact?: boolean;
}

export interface UiNumberValue extends UiNumberLimits {
    value: number;
}

export function roundToDecimals(value: number, decimals: number): number {
    const scale = DECIMAL_BASE ** decimals;
    return Math.round(value * scale) / scale;
}

export function decimalsOf(value: number): number {
    const [digits, exponent = NO_EXPONENT] = String(value).split("e");
    const [, fraction = ""] = digits.split(".");
    return Math.max(NO_DECIMALS, fraction.length - Number(exponent));
}

function inRange(value: number, limits: Readonly<UiNumberLimits>): number {
    return Math.min(limits.max, Math.max(limits.min, value));
}

export function clampedNumber(value: number, limits: Readonly<UiNumberLimits>): number {
    return inRange(limits.exact === true ? value : roundToDecimals(value, limits.decimals), limits);
}

export function steppedNumber(value: number, steps: number, limits: Readonly<UiNumberLimits>): number {
    const stepped = value + steps * limits.step;
    if (limits.exact !== true) return clampedNumber(stepped, limits);
    const decimals = Math.min(MAX_FIXED_DECIMALS, Math.max(limits.decimals, decimalsOf(value), decimalsOf(limits.step)));
    return inRange(Number(stepped.toFixed(decimals)) + POSITIVE_ZERO, limits);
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

export function numberFieldText(value: number, limits: Readonly<UiNumberLimits>): string {
    if (limits.exact !== true) return formattedNumber(value, limits.decimals);
    const decimals = decimalsOf(value);
    return decimals > MAX_FIXED_DECIMALS ? String(value) : formattedNumber(value, Math.max(limits.decimals, decimals));
}

export function parsedNumber(text: string, limits: Readonly<UiNumberLimits>): number | undefined {
    const trimmed = text.trim();
    const parsed = Number(trimmed);
    if (trimmed.length === 0 || !Number.isFinite(parsed)) return undefined;
    return clampedNumber(parsed, limits);
}
