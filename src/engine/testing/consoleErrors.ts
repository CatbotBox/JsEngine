import {consoleOverride} from "../debugging";
import {originalConsole} from "../debugging/originalConsole";

function ignore(): void {
}

export function consoleErrorsDuring(action: () => void): string[] {
    const errors: string[] = [];
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods.error = (...args: unknown[]) => errors.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        action();
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return errors;
}
