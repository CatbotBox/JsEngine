import {existsSync} from "fs";
import {join} from "path";
import {CliError} from "../cliArguments";
import {REPO_ROOT, repoRelative, SOURCE_ROOT, WINDOW_DIST} from "../repoPaths";
import {bundleLogLines} from "./bundleLogs";

export const APP_ICON_DIRECTORY = join(REPO_ROOT, "assets", "icon");
export const APP_ICON_ICO_FILE = "icon.ico";
export const APP_ICON_ICNS_FILE = "icon.icns";
export const APP_ICON_PNG_FILE = "icon.png";
export const APP_ICON_MASKABLE_FILE = "icon-maskable.png";
export const PROJECT_ICON_FOLDER = "icon";

const ICON_GENERATOR_COMMAND = "bun scripts/generateAppIcon.ts";

const MAIN_PROCESS_ENTRY = join(SOURCE_ROOT, "editor", "desktop", "main.ts");
const MAIN_PROCESS_BUNDLE = "main.js";

export function projectIconFilePath(project: string, fileName: string): string {
    const projectIcon = join(project, PROJECT_ICON_FOLDER, fileName);
    if (existsSync(projectIcon)) return projectIcon;
    const path = join(APP_ICON_DIRECTORY, fileName);
    if (!existsSync(path)) throw new CliError(`${repoRelative(path)} is missing; run ${ICON_GENERATOR_COMMAND}`);
    return path;
}

export async function bundleMainProcess(outdir = WINDOW_DIST): Promise<string> {
    const result = await Bun.build({
        entrypoints: [MAIN_PROCESS_ENTRY],
        outdir,
        target: "node",
        format: "cjs",
        external: ["electron"],
    });
    if (!result.success) throw new CliError("bundling the Electron main process failed:", bundleLogLines(result.logs));
    return join(outdir, MAIN_PROCESS_BUNDLE);
}

export function electronEnvironment(): Record<string, string | undefined> {
    const {ELECTRON_RUN_AS_NODE: _, ...environment} = process.env;
    return environment;
}
