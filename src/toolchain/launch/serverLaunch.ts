import {runWithInheritedStdio} from "./inheritedProcess";
import {runtimeCommandOf, startFixOf} from "./runtimeCommands";
import type {GameRuntime} from "./runtimeCommands";

export interface ServerLaunchOptions {
    readonly runtime: GameRuntime;
    readonly port?: number;
}

const PORT_FLAG = "--port";

export function serverCommandFor(entry: string, {runtime, port}: ServerLaunchOptions): string[] {
    const portArguments = port === undefined ? [] : [PORT_FLAG, String(port)];
    return [...runtimeCommandOf(runtime), entry, ...portArguments];
}

export async function launchServer(entry: string, options: ServerLaunchOptions): Promise<number> {
    return await runWithInheritedStdio(serverCommandFor(entry, options), startFixOf(options.runtime));
}
