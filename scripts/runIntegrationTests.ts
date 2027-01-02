import {spawn} from "child_process";
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {join, relative, resolve} from "path";
import {HAS_PROCESS_GROUPS, killProcessGroup, nodeCommandFor, unbundledNodeCommandFor} from "../tests/support/childServers";
import type {Command} from "../tests/support/childServers";
import {recordedSkips, SKIPS_FILE_VARIABLE} from "../tests/support/integrationSkips";
import type {IntegrationSkip} from "../tests/support/integrationSkips";
import {inTemporaryFolder} from "../tests/support/temporaryFolder";
import {CHECKS_FOLDER, runInTurn, SKIP_QUEUE_VARIABLE} from "./heavyJobQueue";
import {eachAtOnce, jobsAtOnceOn, ONE_JOB} from "./jobsAtOnce";

const ROOT = resolve(__dirname, "..");
const INTEGRATION_TESTS = join(ROOT, "tests", "integration");
const INTEGRATION_SUFFIX = ".integration.ts";
const RUN_FOLDER_PREFIX = "jsengine-integration-";
const SKIPS_FILE = "skips.jsonl";
const ON_NODE_FLAG = "--on-node";
const NO_ORPHANS_FLAG = "--no-orphans";
const INHERITED_NO_ORPHANS_VARIABLE = "BUN_FEATURE_FLAG_NO_ORPHANS";
const LOADS_PROJECT_MODULES_BY_PATH = /(blueprintProject|demo3dSetup|newProjectTemplates|projectDataAssets|projectSchemas|restoreOrder|systemOrder)\.integration/;
const TIMED_ALONE = /editorWorker|perf/;
const FILE_LIMIT_MINUTES = 15;
const MS_PER_MINUTE = 60000;
const ONE_AT_ONCE = 1;
const MOST_FILES_WITHOUT_WAITING = 2;
const FIRST_ARGUMENT = 2;
const ARGUMENTS = process.argv.slice(FIRST_ARGUMENT);
const ON_NODE = ARGUMENTS.includes(ON_NODE_FLAG);
const TIMES_FILE = join(CHECKS_FOLDER, `integrationMs.${ON_NODE ? "node" : "bun"}.json`);

type FileTimes = Readonly<Record<string, number>>;

interface FileOutcome {
    readonly output: string;
    readonly passed: boolean;
}

interface FileResult {
    readonly name: string;
    readonly ms: number;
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

function commandFor(file: string, folder: string): Command {
    if (!ON_NODE) return [process.execPath, file];
    return LOADS_PROJECT_MODULES_BY_PATH.test(file) ? unbundledNodeCommandFor(file) : nodeCommandFor(file, folder);
}

function outcomeOf(file: string, folder: string, skipsFile: string): Promise<FileOutcome> {
    return new Promise((settle, fail) => {
        const [executable, ...args] = commandFor(file, folder), output: Buffer[] = [], child = spawn(executable, args, {cwd: ROOT, detached: HAS_PROCESS_GROUPS, stdio: ["ignore", "pipe", "pipe"], env: {...process.env, [INHERITED_NO_ORPHANS_VARIABLE]: undefined, [SKIPS_FILE_VARIABLE]: skipsFile}});
        const settleWith = (passed: boolean, lastLine = ""): void => {
            clearTimeout(limit);
            settle({output: Buffer.concat(output).toString("utf8") + lastLine, passed});
        };
        const limit = setTimeout(() => {
            killProcessGroup(child, "SIGKILL");
            settleWith(false, `FAIL stopped: it ran into the limit of ${FILE_LIMIT_MINUTES} minutes\n`);
        }, FILE_LIMIT_MINUTES * MS_PER_MINUTE);
        for (const stream of [child.stdout, child.stderr]) stream.on("data", (bytes: Buffer) => output.push(bytes));
        child.on("error", fail);
        child.on("close", exitCode => settleWith(exitCode === 0));
    });
}

async function runFile(file: string, folder: string): Promise<FileResult> {
    const name = nameOf(file), skipsFile = join(folder, SKIPS_FILE), started = performance.now();
    mkdirSync(folder);
    const {output, passed} = await outcomeOf(file, folder, skipsFile).catch((error: Error) => ({output: `${error.stack}\n`, passed: false}));
    const skips = recordedSkips(skipsFile);
    rmSync(folder, {recursive: true, force: true});
    process.stdout.write(`=== ${name}\n${output}`);
    return {name, ms: Math.round(performance.now() - started), passed, skips};
}

function knownTimes(): FileTimes {
    try {
        return existsSync(TIMES_FILE) ? JSON.parse(readFileSync(TIMES_FILE, "utf8")) as FileTimes : {};
    } catch {
        return {};
    }
}

function keepTimes(results: readonly FileResult[]): void {
    mkdirSync(CHECKS_FOLDER, {recursive: true});
    writeFileSync(TIMES_FILE, JSON.stringify({...knownTimes(), ...Object.fromEntries(results.map(({name, ms}) => [name, ms]))}));
}

function longestFirst(files: readonly string[], times: FileTimes): string[] {
    const msOf = (file: string): number => times[nameOf(file)] ?? Number.MAX_VALUE;
    return [...files].sort((a, b) => msOf(b) - msOf(a));
}

async function resultsOf(files: readonly string[]): Promise<FileResult[]> {
    const ordered = longestFirst(files, knownTimes()), isTimed = (file: string): boolean => TIMED_ALONE.test(nameOf(file)), results: FileResult[] = [];
    await inTemporaryFolder(RUN_FOLDER_PREFIX, async folder => {
        const runNext = async (file: string): Promise<void> => {
            results.push(await runFile(file, join(folder, String(files.indexOf(file)))));
        };
        await eachAtOnce(ordered.filter(file => !isTimed(file)), jobsAtOnceOn(), runNext);
        await eachAtOnce(ordered.filter(isTimed), ONE_AT_ONCE, runNext);
    });
    return results.sort((a, b) => a.name < b.name ? -1 : 1);
}

function isWholeFile(skip: IntegrationSkip): boolean {
    return skip.partOrNullForWholeFile === null;
}

function list(heading: string, lines: readonly string[]): void {
    if (lines.length > 0) console.log([`\n${heading}`, ...lines.map(line => `  ${line}`)].join("\n"));
}

async function main(): Promise<void> {
    const wanted = ARGUMENTS.filter(argument => argument !== ON_NODE_FLAG);
    const files = integrationTestsUnder(INTEGRATION_TESTS).filter(file => wanted.length === 0 || wanted.some(part => nameOf(file).includes(part))).sort();
    if (files.length === 0) {
        console.error(`no *${INTEGRATION_SUFFIX} files found under tests/integration/${wanted.length === 0 ? "" : ` with ${wanted.join(" or ")} in their name`}`);
        process.exit(1);
    }

    const waitsItsTurn = files.length > MOST_FILES_WITHOUT_WAITING || jobsAtOnceOn() === ONE_JOB;
    if (waitsItsTurn && process.env[SKIP_QUEUE_VARIABLE] === undefined) {
        process.exit(await runInTurn([process.execPath, NO_ORPHANS_FLAG, __filename, ...ARGUMENTS]));
    }

    const results = await resultsOf(files);
    keepTimes(results);
    const failed = results.filter(result => !result.passed);
    const skipped = results.filter(result => result.passed && result.skips.some(isWholeFile));
    const passed = results.filter(result => result.passed && !skipped.includes(result));
    list("Skipped, nothing checked:", skipped.map(({name, skips}) => `${name}: ${skips.filter(isWholeFile).map(skip => skip.reason).join("; ")}`));
    list("Passed, with a part skipped:", passed.flatMap(({name, skips}) => skips.map(skip => `${name}, ${skip.partOrNullForWholeFile}: ${skip.reason}`)));
    list("Failed:", failed.map(result => result.name));
    console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped of ${files.length} integration test files`);
    if (failed.length > 0) process.exit(1);
}

void main();
