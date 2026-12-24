import {spawnSync} from "child_process";
import type {ChildProcess} from "child_process";
import {basename, join} from "path";

const BUN_EXECUTABLE_ON_PATH = "bun";
const WINDOWS_PLATFORM = "win32";
const TERMINATE_SIGNAL = "SIGTERM";
const ONLY_ASK_SIGNAL = 0;
const BUNDLE_SCRIPT = join(__dirname, "bundleForNode.ts");
const TYPESCRIPT_EXTENSION = ".ts";
const BUNDLE_EXTENSION = ".js";

export type Command = readonly [string, ...string[]];

export const HAS_PROCESS_GROUPS = process.platform !== WINDOWS_PLATFORM;

export function bunExecutable(): string {
    return typeof Bun !== "undefined" ? process.execPath : BUN_EXECUTABLE_ON_PATH;
}

export function nodeCommandFor(script: string, bundleFolder: string): Command {
    const build = spawnSync(bunExecutable(), [BUNDLE_SCRIPT, script, bundleFolder], {encoding: "utf8"});
    if (build.status !== 0) throw new Error(`bun could not bundle ${script} for node: ${build.error?.message ?? build.stderr}`);
    return ["node", "--enable-source-maps", join(bundleFolder, basename(script, TYPESCRIPT_EXTENSION) + BUNDLE_EXTENSION)];
}

export function unbundledNodeCommandFor(script: string): Command {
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

export function isRunning(processId: number): boolean {
    try {
        process.kill(processId, ONLY_ASK_SIGNAL);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === "EPERM";
    }
}

export function killProcessGroup(child: ChildProcess, signal: NodeJS.Signals = TERMINATE_SIGNAL): void {
    const pid = child.pid;
    if (pid === undefined) return;
    try {
        if (HAS_PROCESS_GROUPS) process.kill(-pid, signal);
        else spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {stdio: "ignore"});
    } catch {
        child.kill(signal);
    }
}
