import {runWithInheritedStdio} from "./inheritedProcess";

export interface TerminalLaunchOptions {
    readonly node: boolean;
    readonly watch: boolean;
}

const NODE_COMMAND: readonly string[] = ["node", "-r", "ts-node/register/transpile-only"];
const WATCH_FLAG = "--watch";

function commandFor(entry: string, options: TerminalLaunchOptions): string[] {
    if (options.node) return [...NODE_COMMAND, entry];
    return [process.execPath, ...(options.watch ? [WATCH_FLAG] : []), entry];
}

export async function launchTerminal(entry: string, options: TerminalLaunchOptions): Promise<number> {
    const fix = options.node ? "install node >= 22 or drop --node" : "check that bun can start";
    return await runWithInheritedStdio(commandFor(entry, options), fix);
}
