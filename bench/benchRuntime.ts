const DEFAULT_ROUNDS = 7;
const BLOCKING_GC = true;

export type GcMode = { label: string, collect: () => void };

export function detectGc(): GcMode {
    const bun = (globalThis as { Bun?: { gc(force: boolean): void } }).Bun;
    if (bun) return {label: "forced before each sample (Bun.gc)", collect: () => bun.gc(BLOCKING_GC)};
    const gc = (globalThis as { gc?: () => void }).gc;
    if (gc) return {label: "forced before each sample (global.gc)", collect: gc};
    return {label: "not forced (run node with --expose-gc)", collect: () => {}};
}

export function runtimeLabel(): string {
    const bunVersion = (process.versions as Record<string, string | undefined>).bun;
    return bunVersion ? `bun ${bunVersion}` : `node ${process.version}`;
}

export function parseRounds(): number {
    const i = process.argv.indexOf("--rounds");
    if (i < 0) return DEFAULT_ROUNDS;
    const n = Number(process.argv[i + 1]);
    if (!Number.isInteger(n) || n < 1) throw new Error("--rounds expects a positive integer");
    return n;
}

export function timeCalls<T extends object>(target: T, method: keyof T & string, add: (ms: number) => void): void {
    const original = (target[method] as (...args: unknown[]) => unknown).bind(target);
    (target as Record<string, unknown>)[method] = (...args: unknown[]) => {
        const started = performance.now();
        const result = original(...args);
        add(performance.now() - started);
        return result;
    };
}
