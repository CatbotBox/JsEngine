import {join} from "path";
import {CliError} from "../cliArguments";
import {SOURCE_ROOT, WINDOW_DIST} from "../repoPaths";

const MAIN_PROCESS_ENTRY = join(SOURCE_ROOT, "editor", "desktop", "main.ts");
const MAIN_PROCESS_BUNDLE = "main.js";

export async function bundleMainProcess(outdir = WINDOW_DIST): Promise<string> {
    const result = await Bun.build({
        entrypoints: [MAIN_PROCESS_ENTRY],
        outdir,
        target: "node",
        format: "cjs",
        external: ["electron"],
    });
    if (!result.success) throw new CliError("bundling the Electron main process failed:", result.logs.map(String));
    return join(outdir, MAIN_PROCESS_BUNDLE);
}

export function electronEnvironment(): Record<string, string | undefined> {
    const {ELECTRON_RUN_AS_NODE: _, ...environment} = process.env;
    return environment;
}
