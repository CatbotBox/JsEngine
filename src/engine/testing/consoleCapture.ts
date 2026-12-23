import {consoleOverride} from "../debugging/consoleOverride";
import {originalConsole} from "../debugging/originalConsole";

export type ConsoleMethod = "log" | "warn" | "error";

function ignore(): void {
}

function captureConsole(messagesByMethod: Partial<Record<ConsoleMethod, string[]>>): () => void {
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    for (const [method, messages] of Object.entries(messagesByMethod)) methods[method] = (...args) => messages.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    return () => {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    };
}

export function consoleMessagesDuring(method: ConsoleMethod, action: () => void): string[] {
    const messages: string[] = [];
    const stopCapturing = captureConsole({[method]: messages});
    try {
        action();
    } finally {
        stopCapturing();
    }
    return messages;
}

export interface CapturedConsole {
    readonly logs: string[];
    readonly warnings: string[];
    readonly errors: string[];
}

export async function capturedConsole(run: (captured: CapturedConsole) => void | Promise<void>): Promise<CapturedConsole> {
    const captured: CapturedConsole = {logs: [], warnings: [], errors: []};
    const stopCapturing = captureConsole({log: captured.logs, warn: captured.warnings, error: captured.errors});
    try {
        await run(captured);
    } finally {
        stopCapturing();
    }
    return captured;
}
