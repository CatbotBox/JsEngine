const DEFAULT_POLL_INTERVAL_MS = 20;

export interface WaitOptions {
    readonly step?: () => unknown;
    readonly pollIntervalMs?: number;
}

export type WaitCondition = () => boolean | Promise<boolean>;

export function sleep(ms: number): Promise<void> {
    return new Promise(done => setTimeout(done, ms));
}

export async function waitUntil(condition: WaitCondition, timeoutMs: number, {step, pollIntervalMs = DEFAULT_POLL_INTERVAL_MS}: WaitOptions = {}): Promise<boolean> {
    const deadline = performance.now() + timeoutMs;
    while (!await condition()) {
        if (performance.now() > deadline) return false;
        await sleep(pollIntervalMs);
        await step?.();
    }
    return true;
}

export function waiterWithin(timeoutMs: number, options?: WaitOptions): (condition: WaitCondition) => Promise<boolean> {
    return condition => waitUntil(condition, timeoutMs, options);
}
