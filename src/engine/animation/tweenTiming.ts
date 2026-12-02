import {LoopMode} from "./loopMode";

const START = 0;
const END = 1;
const PING_PONG_LEGS = 2;

export function tweenProgress(elapsedMs: number, delayMs: number, durationMs: number, loop: LoopMode): number {
    const activeMs = elapsedMs - delayMs;
    if (activeMs < START) return START;
    if (durationMs <= START) return END;
    switch (loop) {
        case LoopMode.Once:
            return Math.min(END, activeMs / durationMs);
        case LoopMode.Loop:
            return (activeMs % durationMs) / durationMs;
        case LoopMode.PingPong: {
            const cycleMs = PING_PONG_LEGS * durationMs, legMs = activeMs % cycleMs;
            return legMs <= durationMs ? legMs / durationMs : (cycleMs - legMs) / durationMs;
        }
    }
}

export function isTweenComplete(elapsedMs: number, delayMs: number, durationMs: number, loop: LoopMode): boolean {
    return loop === LoopMode.Once && elapsedMs - delayMs >= durationMs;
}
