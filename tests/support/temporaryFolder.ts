import {mkdtempSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";

const INTERRUPTIONS = ["SIGINT", "SIGTERM"] as const;
const INTERRUPTED_EXIT_CODE = 1;

function exitInterrupted(): void {
    process.exit(INTERRUPTED_EXIT_CODE);
}

export async function inTemporaryFolder<Result>(prefix: string, use: (folder: string) => Promise<Result>): Promise<Result> {
    const folder = mkdtempSync(join(tmpdir(), prefix)), remove = (): void => rmSync(folder, {recursive: true, force: true});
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
