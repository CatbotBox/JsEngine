import {runWithInheritedStdio} from "./inheritedProcess";

const PORT_FLAG = "--port";
const BUN_START_FIX = "check that bun can start";

export async function launchServer(entry: string, port: number | undefined): Promise<number> {
    const portArguments = port === undefined ? [] : [PORT_FLAG, String(port)];
    return await runWithInheritedStdio([process.execPath, entry, ...portArguments], BUN_START_FIX);
}
