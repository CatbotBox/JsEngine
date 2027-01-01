import {join} from "path";
import {CliError} from "../cliArguments";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {REPO_ROOT, repoRelative} from "../repoPaths";

export const APP_ICON_DIRECTORY = join(REPO_ROOT, "assets", "icon");
export const APP_ICON_ICO_FILE = "icon.ico";
export const APP_ICON_ICNS_FILE = "icon.icns";
export const APP_ICON_PNG_FILE = "icon.png";
export const APP_ICON_MASKABLE_FILE = "icon-maskable.png";
export const PROJECT_ICON_FOLDER = "icon";

const ICON_GENERATOR_COMMAND = "bun scripts/generateAppIcon.ts";

export function projectIconFilePath(project: string, fileName: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string {
    const projectIcon = join(project, PROJECT_ICON_FOLDER, fileName);
    if (fileSystem.exists(projectIcon)) return projectIcon;
    const path = join(APP_ICON_DIRECTORY, fileName);
    if (!fileSystem.exists(path)) throw new CliError(`${repoRelative(path)} is missing; run ${ICON_GENERATOR_COMMAND}`);
    return path;
}
