import {runWithInheritedStdio} from "./inheritedProcess";
import {runtimeCommandOf, startFixOf} from "./runtimeCommands";
import type {GameRuntime} from "./runtimeCommands";

export interface TerminalLaunchOptions {
    readonly runtime: GameRuntime;
    readonly watch: boolean;
    readonly joinUrl?: string;
}

const WATCH_FLAG = "--watch";
const JOIN_FLAG = "--join";

export function terminalCommandFor(entry: string, options: TerminalLaunchOptions): string[] {
    const gameArguments = options.joinUrl === undefined ? [] : [JOIN_FLAG, options.joinUrl];
    return [...runtimeCommandOf(options.runtime), ...(options.watch ? [WATCH_FLAG] : []), entry, ...gameArguments];
}

export async function launchTerminal(entry: string, options: TerminalLaunchOptions): Promise<number> {
    return await runWithInheritedStdio(terminalCommandFor(entry, options), startFixOf(options.runtime));
}
