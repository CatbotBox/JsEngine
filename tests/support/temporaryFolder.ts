import {mkdtempSync, readdirSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {isRunning} from "./childServers";

const INTERRUPTIONS = ["SIGINT", "SIGTERM"] as const;
const INTERRUPTED_EXIT_CODE = 1;

function exitInterrupted(): void {
    process.exit(INTERRUPTED_EXIT_CODE);
}

function removeFoldersOfEndedProcesses(prefix: string): void {
    for (const name of readdirSync(tmpdir())) {
        const processId = name.startsWith(prefix) ? /^(\d+)-/.exec(name.slice(prefix.length))?.[1] : undefined;
        if (processId !== undefined && !isRunning(Number(processId))) rmSync(join(tmpdir(), name), {recursive: true, force: true});
    }
}

export async function inTemporaryFolder<Result>(prefix: string, use: (folder: string) => Promise<Result>): Promise<Result> {
    removeFoldersOfEndedProcesses(prefix);
    const folder = mkdtempSync(join(tmpdir(), `${prefix}${process.pid}-`)), remove = (): void => rmSync(folder, {recursive: true, force: true});
    for (const signal of INTERRUPTIONS) process.on(signal, exitInterrupted);
    process.on("exit", remove);
    try {
        return await use(folder);
    } finally {
        remove();
        process.off("exit", remove);
        for (const signal of INTERRUPTIONS) process.off(signal, exitInterrupted);
    }
}
