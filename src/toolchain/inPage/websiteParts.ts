import {join} from "path";
import {PROJECT_STATIC_FILES, ROOT_STATIC_FILES, WEB_HOST_FOLDER} from "../build/gamePage";
import {HOME_SCREEN_HEAD} from "../build/homeScreenPage";
import {APP_ICON_DIRECTORY, APP_ICON_ICO_FILE, APP_ICON_MASKABLE_FILE, APP_ICON_PNG_FILE} from "../build/projectIcon";
import {AUTOSTART_HEAD, PROJECT_PAGE_TEMPLATE} from "../build/projectPage";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import {REPO_ROOT, repoRelative} from "../repoPaths";
import type {EngineParts} from "./engineParts";
import {exampleFilesDocument, exampleFilesOf} from "./exampleFiles";
import type {ExampleFilesDocument} from "./exampleFiles";

export interface WebsiteParts {
    readonly engine: EngineParts;
    readonly files: ExampleFilesDocument;
}

const PAGE_FILES: readonly string[] = [
    PROJECT_PAGE_TEMPLATE,
    AUTOSTART_HEAD,
    HOME_SCREEN_HEAD,
    ...[...PROJECT_STATIC_FILES, ...ROOT_STATIC_FILES].map(file => join(WEB_HOST_FOLDER, file)),
    ...[APP_ICON_ICO_FILE, APP_ICON_PNG_FILE, APP_ICON_MASKABLE_FILE].map(file => join(APP_ICON_DIRECTORY, file)),
];

export function websitePartsWith(engine: EngineParts): WebsiteParts {
    return {engine, files: exampleFilesDocument(Object.fromEntries(PAGE_FILES.map(file => [repoRelative(file), DISK_FILE_SYSTEM.readBytes(file)])))};
}

export function mountWebsiteFiles(fileSystem: MemoryFileSystem, {files}: WebsiteParts): void {
    for (const [path, bytes] of Object.entries(exampleFilesOf(files))) fileSystem.write(join(REPO_ROOT, path), bytes);
}
