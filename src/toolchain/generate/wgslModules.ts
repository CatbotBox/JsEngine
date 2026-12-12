import {existsSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {basename, join} from "path";
import {repoRelative, SOURCE_ROOT} from "../repoPaths";

export const WGSL_MODULE_SUFFIX = ".wgsl.generated.ts";

const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", "dist-prod"]);
const WGSL_SUFFIX = ".wgsl";
const TEMPLATE_NAME_SUFFIX = "_WGSL_TEMPLATE";
const CRLF = /\r\n/g;
const LF = "\n";
const WORD_BOUNDARY = /([a-z0-9])([A-Z])/g;
const TEMPLATE_SPECIAL = /\\|`|\$\{/g;

export interface WgslModuleChanges {
    readonly moduleCount: number;
    readonly written: readonly string[];
    readonly removed: readonly string[];
}

function filesUnder(directory: string): string[] {
    return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
        const full = join(directory, entry.name);
        if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : filesUnder(full);
        return [full];
    });
}

function withLineFeeds(text: string): string {
    return text.replace(CRLF, LF);
}

function templateConstantName(wgslFile: string): string {
    return basename(wgslFile, WGSL_SUFFIX).replace(WORD_BOUNDARY, "$1_$2").toUpperCase() + TEMPLATE_NAME_SUFFIX;
}

function generatedModuleText(wgslFile: string): string {
    const escaped = withLineFeeds(readFileSync(wgslFile, "utf8")).replace(TEMPLATE_SPECIAL, special => `\\${special}`);
    return `export const ${templateConstantName(wgslFile)} = \`${escaped}\`;${LF}`;
}

function wgslModuleOf(wgslFile: string): string {
    return wgslFile.slice(0, -WGSL_SUFFIX.length) + WGSL_MODULE_SUFFIX;
}

function wgslFileOf(wgslModule: string): string {
    return wgslModule.slice(0, -WGSL_MODULE_SUFFIX.length) + WGSL_SUFFIX;
}

function isOutdated(wgslFile: string): boolean {
    const wgslModule = wgslModuleOf(wgslFile);
    return !existsSync(wgslModule) || withLineFeeds(readFileSync(wgslModule, "utf8")) !== generatedModuleText(wgslFile);
}

export function writeWgslModules(): WgslModuleChanges {
    const files = filesUnder(SOURCE_ROOT).sort();
    const wgslFiles = files.filter(file => file.endsWith(WGSL_SUFFIX));
    const written = wgslFiles.filter(isOutdated).map(wgslFile => {
        writeFileSync(wgslModuleOf(wgslFile), generatedModuleText(wgslFile));
        return wgslModuleOf(wgslFile);
    });
    const removed = files.filter(file => file.endsWith(WGSL_MODULE_SUFFIX) && !existsSync(wgslFileOf(file)));
    for (const orphan of removed) rmSync(orphan);
    return {moduleCount: wgslFiles.length, written, removed};
}

export function reportWgslModuleChanges(changes: WgslModuleChanges): void {
    for (const file of changes.written) console.log(`wrote ${repoRelative(file)}`);
    for (const file of changes.removed) console.log(`removed ${repoRelative(file)}`);
}
