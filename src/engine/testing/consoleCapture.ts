import {consoleOverride} from "../debugging/consoleOverride";
import {originalConsole} from "../debugging/originalConsole";

export type ConsoleMethod = "log" | "warn" | "error";

function ignore(): void {
}

export function consoleMessagesDuring(method: ConsoleMethod, action: () => void): string[] {
    const messages: string[] = [];
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods[method] = (...args: unknown[]) => messages.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        action();
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return messages;
}

export interface CapturedConsole {
    readonly warnings: string[];
    readonly errors: string[];
}

export async function capturedConsole(run: (captured: CapturedConsole) => void | Promise<void>): Promise<CapturedConsole> {
    const captured: CapturedConsole = {warnings: [], errors: []};
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.warn = (...args: unknown[]) => captured.warnings.push(args.map(String).join(" "));
    methods.error = (...args: unknown[]) => captured.errors.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        await run(captured);
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return captured;
}
