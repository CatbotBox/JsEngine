const WARMUP_ITERS_MAX = 1000;
const MIN_TOTAL_MS = 50;
const MIN_RUNS = 3;
const MAX_RUNS = 50;
const US_PER_MS = 1000;
const LABEL_COLUMN_WIDTH = 34;

export function bench(label: string, iters: number, fn: () => void): number {
    for (let i = 0; i < Math.min(iters, WARMUP_ITERS_MAX); i++) fn();
    let total = 0;
    let runs = 0;
    let best = Infinity;
    while (total < MIN_TOTAL_MS || runs < MIN_RUNS) {
        const t0 = performance.now();
        for (let i = 0; i < iters; i++) fn();
        const ms = performance.now() - t0;
        total += ms;
        runs++;
        if (ms < best) best = ms;
        if (runs > MAX_RUNS) break;
    }
    const per = best / iters;
    console.log("  " + label.padEnd(LABEL_COLUMN_WIDTH) + (per * US_PER_MS).toFixed(4) + " us/iter");
    return per;
}
