export const PERCENT = 100;
export const P10 = 0.1;
export const P50 = 0.5;
export const P90 = 0.9;

const NOT_A_NUMBER = Number.NaN;

export function percentile(values: readonly number[], fraction: number): number {
    if (values.length === 0) return NOT_A_NUMBER;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))];
}

export function mean(values: readonly number[]): number {
    return values.length === 0 ? NOT_A_NUMBER : values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function share(count: number, total: number): number {
    return total === 0 ? NOT_A_NUMBER : count / total * PERCENT;
}

export function countsOf(keys: readonly string[]): [string, number][] {
    const counts = new Map<string, number>();
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
