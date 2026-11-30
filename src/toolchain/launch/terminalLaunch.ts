import {runWithInheritedStdio} from "./inheritedProcess";

export interface TerminalLaunchOptions {
    readonly node: boolean;
    readonly watch: boolean;
    readonly joinUrl?: string;
}

const NODE_COMMAND: readonly string[] = ["node", "-r", "ts-node/register/transpile-only"];
const WATCH_FLAG = "--watch";
const JOIN_FLAG = "--join";

export function terminalCommandFor(entry: string, options: TerminalLaunchOptions): string[] {
    const gameArguments = options.joinUrl === undefined ? [] : [JOIN_FLAG, options.joinUrl];
    if (options.node) return [...NODE_COMMAND, entry, ...gameArguments];
    return [process.execPath, ...(options.watch ? [WATCH_FLAG] : []), entry, ...gameArguments];
}

export async function launchTerminal(entry: string, options: TerminalLaunchOptions): Promise<number> {
    const fix = options.node ? "install node >= 22 or drop --node" : "check that bun can start";
    return await runWithInheritedStdio(terminalCommandFor(entry, options), fix);
}
