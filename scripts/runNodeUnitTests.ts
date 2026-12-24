import {spawn} from "child_process";
import {readdirSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {nodeCommandFor, unbundledNodeCommandFor} from "../tests/support/childServers";
import type {Command} from "../tests/support/childServers";
import {inTemporaryFolder} from "../tests/support/temporaryFolder";
import {eachAtOnce, jobsAtOnceOn} from "./jobsAtOnce";
import {countsOf, filesOfPart, partCountFor, problemOf, summaryLines, totalOf, withoutSummary} from "./nodeUnitParts";
import type {PartOutcome, TestCounts} from "./nodeUnitParts";

const ROOT = resolve(__dirname, "..");
const TEST_FOLDERS = ["src", "demo", "scripts", "tests"];
const BUN_ONLY_FOLDERS = [join(ROOT, "src", "toolchain")];
const LOADS_GENERATED_MODULES_BY_PATH = join(ROOT, "scripts", "docs");
const TEST_SUFFIX = ".test.ts";
const BUNDLE_FOLDER_PREFIX = "jsengine-node-units-";
const AT_ONCE_FLAG = "--at-once";
const TAP_OUTPUT = "--test-reporter=tap";
const FIRST_PART_NUMBER = 1;

interface Part {
    readonly name: string;
    readonly files: readonly string[];
    readonly commandFor: (entry: string, folder: string) => Command;
}

function testFilesIn(folder: string): string[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return BUN_ONLY_FOLDERS.includes(path) ? [] : testFilesIn(path);
        return entry.name.endsWith(TEST_SUFFIX) ? [path] : [];
    });
}

function wantedPartsAtOnceOrNone(): number | undefined {
    const at = process.argv.indexOf(AT_ONCE_FLAG);
    if (at < 0) return undefined;
    const number = Number(process.argv[at + 1]);
    if (Number.isInteger(number) && number >= 0) return number;
    console.error(`${AT_ONCE_FLAG} needs a whole number after it`);
    process.exit(1);
}

function partsOf(files: readonly string[]): Part[] {
    const unbundled = files.filter(file => file.startsWith(LOADS_GENERATED_MODULES_BY_PATH)), bundled = files.filter(file => !unbundled.includes(file));
    const partCount = partCountFor(bundled.length);
    return [
        {name: "docs part", files: unbundled, commandFor: unbundledNodeCommandFor},
        ...Array.from({length: partCount}, (_, part) => ({name: `part ${part + FIRST_PART_NUMBER} of ${partCount}`, files: filesOfPart(bundled, part, partCount), commandFor: nodeCommandFor})),
    ];
}

function runPart({name, files, commandFor}: Part, folder: string): Promise<PartOutcome> {
    const entry = join(folder, `${name.replaceAll(" ", "-")}.ts`), output: Buffer[] = [];
    writeFileSync(entry, files.map(file => `require(${JSON.stringify(file)});\n`).join(""));
    const [node, ...args] = commandFor(entry, folder);
    return new Promise(settle => {
        const child = spawn(node, [TAP_OUTPUT, ...args], {cwd: ROOT, stdio: ["ignore", "pipe", "pipe"]});
        for (const stream of [child.stdout, child.stderr]) stream.on("data", (bytes: Buffer) => output.push(bytes));
        child.on("error", error => settle({output: `${error.stack}\n`, exitCode: null, signal: null}));
        child.on("close", (exitCode, signal) => settle({output: Buffer.concat(output).toString("utf8"), exitCode, signal}));
    });
}

async function main(): Promise<void> {
    const files = TEST_FOLDERS.flatMap(folder => testFilesIn(join(ROOT, folder)).sort());
    const atOnce = wantedPartsAtOnceOrNone() || jobsAtOnceOn();
    const started = performance.now(), counts: TestCounts[] = [], problems: string[] = [];
    await inTemporaryFolder(BUNDLE_FOLDER_PREFIX, folder => eachAtOnce(partsOf(files), atOnce, async part => {
        const outcome = await runPart(part, folder), problem = problemOf(outcome);
        process.stdout.write(`# ${part.name}\n${withoutSummary(outcome.output)}`);
        counts.push(countsOf(outcome.output));
        if (problem !== undefined) problems.push(`${part.name} ${problem}`);
    }));
    for (const line of summaryLines(totalOf(counts), performance.now() - started)) console.log(line);
    for (const problem of problems) console.error(problem);
    if (problems.length > 0) process.exitCode = 1;
}

void main();
