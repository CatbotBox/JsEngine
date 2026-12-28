export interface MatchClock {
    now(): number;
    after(delayMs: number, action: () => void): () => void;
}

export const SYSTEM_CLOCK: MatchClock = {
    now: () => performance.now(),
    after: (delayMs, action) => {
        const timer = setTimeout(action, delayMs);
        return () => clearTimeout(timer);
    },
};
