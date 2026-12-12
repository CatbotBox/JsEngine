import {existsSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {basename, join, relative, resolve} from "path";

const ROOT = resolve(__dirname, "..");
const SOURCE_ROOT = join(ROOT, "src");
const SKIPPED_DIRECTORIES = new Set(["node_modules", "dist", "dist-prod"]);
const WGSL_SUFFIX = ".wgsl";
const GENERATED_SUFFIX = ".wgsl.generated.ts";
const TEMPLATE_NAME_SUFFIX = "_WGSL_TEMPLATE";
const CHECK_FLAG = "--check";
const CRLF = /\r\n/g;
const LF = "\n";
const WORD_BOUNDARY = /([a-z0-9])([A-Z])/g;
const TEMPLATE_SPECIAL = /\\|`|\$\{/g;
const EXIT_FAILURE = 1;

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

function generatedFileOf(wgslFile: string): string {
    return wgslFile.slice(0, -WGSL_SUFFIX.length) + GENERATED_SUFFIX;
}

function wgslFileOf(generatedFile: string): string {
    return generatedFile.slice(0, -GENERATED_SUFFIX.length) + WGSL_SUFFIX;
}

function fromRoot(file: string): string {
    return relative(ROOT, file).split("\\").join("/");
}

function main(): void {
    const files = filesUnder(SOURCE_ROOT).sort();
    const wgslFiles = files.filter(file => file.endsWith(WGSL_SUFFIX));
    const orphans = files.filter(file => file.endsWith(GENERATED_SUFFIX) && !existsSync(wgslFileOf(file)));
    const outdated = wgslFiles.filter(file => {
        const generated = generatedFileOf(file);
        return !existsSync(generated) || withLineFeeds(readFileSync(generated, "utf8")) !== generatedModuleText(file);
    });
    if (process.argv.includes(CHECK_FLAG)) {
        const problems = [
            ...outdated.map(file => `${fromRoot(generatedFileOf(file))} is ${existsSync(generatedFileOf(file)) ? "stale" : "missing"}`),
            ...orphans.map(file => `${fromRoot(file)} has no ${fromRoot(wgslFileOf(file))}`),
        ];
        for (const problem of problems) console.error(problem);
        if (problems.length > 0) {
            console.error("run bun run generate:wgsl");
            process.exit(EXIT_FAILURE);
        }
        console.log(`${wgslFiles.length} WGSL modules up to date`);
        return;
    }
    for (const file of outdated) {
        writeFileSync(generatedFileOf(file), generatedModuleText(file));
        console.log(`wrote ${fromRoot(generatedFileOf(file))}`);
    }
    for (const file of orphans) {
        rmSync(file);
        console.log(`removed ${fromRoot(file)}`);
    }
    console.log(`${wgslFiles.length} WGSL modules up to date`);
}

main();
