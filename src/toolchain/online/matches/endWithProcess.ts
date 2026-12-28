const STOP_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

export interface EndableMatches {
    close(): Promise<void>;
    kill(): void;
}

export function endWithThisProcess(matches: EndableMatches): void {
    process.on("exit", () => matches.kill());
    for (const signal of STOP_SIGNALS) process.once(signal, () => void matches.close().finally(() => process.kill(process.pid, signal)));
}
