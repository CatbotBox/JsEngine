import {spawnSync} from "child_process";
import {mkdtempSync, readdirSync, rmSync} from "fs";
import {tmpdir} from "os";
import {join, relative, resolve} from "path";
import {recordedSkips, SKIPS_FILE_VARIABLE} from "../tests/support/integrationSkips";
import type {IntegrationSkip} from "../tests/support/integrationSkips";

const ROOT = resolve(__dirname, "..");
const INTEGRATION_TESTS = join(ROOT, "tests", "integration");
const INTEGRATION_SUFFIX = ".integration.ts";
const SKIPS_FOLDER_PREFIX = join(tmpdir(), "jsengine-integration-");
const FIRST_ARGUMENT = 2;

interface FileResult {
    readonly name: string;
    readonly passed: boolean;
    readonly skips: readonly IntegrationSkip[];
}

function integrationTestsUnder(directory: string): string[] {
    return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return integrationTestsUnder(path);
        return entry.name.endsWith(INTEGRATION_SUFFIX) ? [path] : [];
    });
}

function nameOf(file: string): string {
    return relative(ROOT, file).replace(/\\/g, "/");
}

function runFile(file: string, skipsFile: string): FileResult {
    const name = nameOf(file);
    console.log(`=== ${name}`);
    rmSync(skipsFile, {force: true});
    const {status} = spawnSync(process.execPath, [...process.execArgv, file], {cwd: ROOT, stdio: "inherit", env: {...process.env, [SKIPS_FILE_VARIABLE]: skipsFile}});
    return {name, passed: status === 0, skips: recordedSkips(skipsFile)};
}

function isWholeFile(skip: IntegrationSkip): boolean {
    return skip.partOrNullForWholeFile === null;
}

function list(heading: string, lines: readonly string[]): void {
    if (lines.length > 0) console.log([`\n${heading}`, ...lines.map(line => `  ${line}`)].join("\n"));
}

const wanted = process.argv.slice(FIRST_ARGUMENT);
const files = integrationTestsUnder(INTEGRATION_TESTS).filter(file => wanted.length === 0 || wanted.some(part => nameOf(file).includes(part))).sort();
if (files.length === 0) {
    console.error(`no *${INTEGRATION_SUFFIX} files found under tests/integration/${wanted.length === 0 ? "" : ` with ${wanted.join(" or ")} in their name`}`);
    process.exit(1);
}

const skipsFolder = mkdtempSync(SKIPS_FOLDER_PREFIX);
let results: FileResult[];
try {
    results = files.map((file, index) => runFile(file, join(skipsFolder, String(index))));
} finally {
    rmSync(skipsFolder, {recursive: true, force: true});
}

const failed = results.filter(result => !result.passed);
const skipped = results.filter(result => result.passed && result.skips.some(isWholeFile));
const passed = results.filter(result => result.passed && !skipped.includes(result));
list("Skipped, nothing checked:", skipped.map(({name, skips}) => `${name}: ${skips.filter(isWholeFile).map(skip => skip.reason).join("; ")}`));
list("Passed, with a part skipped:", passed.flatMap(({name, skips}) => skips.map(skip => `${name}, ${skip.partOrNullForWholeFile}: ${skip.reason}`)));
list("Failed:", failed.map(result => result.name));
console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped of ${files.length} integration test files`);
if (failed.length > 0) process.exit(1);
