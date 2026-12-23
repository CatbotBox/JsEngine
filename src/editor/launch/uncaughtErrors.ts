import {errorText} from "../../engine/debugging/errorText";

interface UncaughtErrorEvent {
    readonly error?: unknown;
    readonly message?: string;

    preventDefault(): void;
}

interface UnhandledRejectionEvent {
    readonly reason: unknown;

    preventDefault(): void;
}

interface RuntimeProcess {
    on?(event: "uncaughtException" | "unhandledRejection", listener: (error: unknown) => void): void;
}

export interface UncaughtErrorScope {
    readonly process?: RuntimeProcess;

    addEventListener(type: "error", listener: (event: UncaughtErrorEvent) => void): void;
    addEventListener(type: "unhandledrejection", listener: (event: UnhandledRejectionEvent) => void): void;
}

export const REPEATED_ERROR_QUIET_MS = 5_000;
const UNCAUGHT_ERROR_TEXT = "The game code threw an error that nothing caught:";

class RepeatedErrors {
    private readonly lastSeenMs = new Map<string, number>();

    public constructor(private readonly now: () => number) {
    }

    public startsWith(error: unknown): boolean {
        const text = errorText(error), nowMs = this.now();
        for (const [seen, seenMs] of this.lastSeenMs) if (nowMs - seenMs >= REPEATED_ERROR_QUIET_MS) this.lastSeenMs.delete(seen);
        const isNew = !this.lastSeenMs.has(text);
        this.lastSeenMs.set(text, nowMs);
        return isNew;
    }
}

export function reportUncaughtErrors(scope: UncaughtErrorScope, now: () => number): void {
    const repeated = new RepeatedErrors(now);
    const report = (error: unknown): void => {
        if (repeated.startsWith(error)) console.error(UNCAUGHT_ERROR_TEXT, error);
    };
    scope.addEventListener("error", event => {
        event.preventDefault();
        report(event.error ?? event.message);
    });
    scope.addEventListener("unhandledrejection", event => {
        event.preventDefault();
        report(event.reason);
    });
    scope.process?.on?.("uncaughtException", report);
    scope.process?.on?.("unhandledRejection", report);
}
