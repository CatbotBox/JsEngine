import {spawnSync} from "child_process";
import type {ChildProcess} from "child_process";

const BUN_EXECUTABLE_ON_PATH = "bun";
const WINDOWS_PLATFORM = "win32";
const TERMINATE_SIGNAL = "SIGTERM";

export const HAS_PROCESS_GROUPS = process.platform !== WINDOWS_PLATFORM;

export function bunExecutable(): string {
    return typeof Bun !== "undefined" ? process.execPath : BUN_EXECUTABLE_ON_PATH;
}

export function nodeCommandFor(script: string): readonly [string, ...string[]] {
    return ["node", "-r", "ts-node/register/transpile-only", script];
}

export function printedPort(child: ChildProcess, line: RegExp, timeoutMs: number): Promise<number | undefined> {
    return new Promise(resolve => {
        let output = "";
        const settle = (port: number | undefined): void => {
            clearTimeout(deadline);
            resolve(port);
        };
        const deadline = setTimeout(() => settle(undefined), timeoutMs);
        child.stdout!.on("data", (chunk: Buffer) => {
            output += chunk.toString();
            const match = line.exec(output);
            if (match !== null) settle(Number(match[1]));
        });
        child.on("exit", () => settle(undefined));
    });
}

export function killProcessGroup(child: ChildProcess): void {
    const pid = child.pid;
    if (pid === undefined) return;
    try {
        if (HAS_PROCESS_GROUPS) process.kill(-pid, TERMINATE_SIGNAL);
        else spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {stdio: "ignore"});
    } catch {
        child.kill();
    }
}
