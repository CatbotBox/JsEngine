const FLOAT32_MAX_SIGNIFICANT_DIGITS = 9;

export function shortestFloat32(value: number): number {
    if (!Number.isFinite(value) || Math.fround(value) !== value) return value;
    for (let digits = 1; digits < FLOAT32_MAX_SIGNIFICANT_DIGITS; digits++) {
        const shorter = Number(value.toPrecision(digits));
        if (Math.fround(shorter) === value) return shorter;
    }
    return value;
}
