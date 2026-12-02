import {spawn} from "child_process";
import {existsSync, watch} from "fs";
import {join} from "path";
import {TOOLCHAIN_SERVER_COMMAND} from "./toolchainServerProtocol";

export interface ToolchainServerEvents {
    readonly stdout: (text: string) => void;
    readonly stderr: (text: string) => void;
    readonly ended: (reason: string) => void;
}

export interface ToolchainServerProcess {
    write(text: string): void;
    kill(): void;
}

export type ToolchainServerStarter = (repoRoot: string, bunPath: string, events: ToolchainServerEvents) => ToolchainServerProcess;

export interface Closable {
    close(): void;
}

export type SourceTreeWatcher = (directory: string, onChange: (path: string | undefined) => void) => Closable | undefined;

const TOOLCHAIN_CLI: readonly string[] = ["src", "toolchain", "cli.ts"];
const WATCH_RECURSIVE = {recursive: true} as const;

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function toolchainCliPath(repoRoot: string): string {
    return join(repoRoot, ...TOOLCHAIN_CLI);
}

export function spawnToolchainServer(repoRoot: string, bunPath: string, events: ToolchainServerEvents): ToolchainServerProcess {
    const child = spawn(bunPath, [toolchainCliPath(repoRoot), TOOLCHAIN_SERVER_COMMAND], {
        cwd: repoRoot,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", events.stdout);
    child.stderr.on("data", events.stderr);
    child.stdin.on("error", error => events.ended(describeError(error)));
    child.on("error", error => events.ended(describeError(error)));
    child.on("close", (exitCode, signal) => events.ended(`jsengine ${TOOLCHAIN_SERVER_COMMAND} exited with ${exitCode ?? signal}`));
    return {
        write: text => {
            child.stdin.write(text);
        },
        kill: () => {
            child.kill();
        },
    };
}

export function watchSourceTree(directory: string, onChange: (path: string | undefined) => void): Closable | undefined {
    if (!existsSync(directory)) return undefined;
    try {
        const watcher = watch(directory, WATCH_RECURSIVE, (_event, filename) => onChange(filename === null ? undefined : join(directory, String(filename))));
        watcher.on("error", () => onChange(undefined));
        return watcher;
    } catch {
        return undefined;
    }
}
