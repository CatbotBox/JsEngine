const {spawn} = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {countsOf, filesOfPart, partCountFor, partsAtOnceOn, problemOf, summaryLines, totalOf, withoutSummary} = require("./nodeUnitParts");

const src = path.join(__dirname, "..", "src");
const demo = path.join(__dirname, "..", "demo");
const scripts = __dirname;
const tests = path.join(__dirname, "..", "tests");
const BUN_ONLY_FOLDERS = [path.join(src, "toolchain")];
const PART_FLAG = "--part";
const AT_ONCE_FLAG = "--at-once";
const TAP_OUTPUT = "--test-reporter=tap";
const FIRST_PART_NUMBER = 1;

function collect(dir, out) {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
        const full = path.join(dir, entry.name);
        if (BUN_ONLY_FOLDERS.includes(full)) continue;
        if (entry.isDirectory()) collect(full, out);
        else if (entry.name.endsWith(".test.ts")) out.push(full);
    }
    return out;
}

function numberAfter(flag) {
    const at = process.argv.indexOf(flag);
    if (at < 0) return undefined;
    const number = Number(process.argv[at + 1]);
    if (Number.isInteger(number) && number >= 0) return number;
    console.error(`${flag} needs a whole number after it`);
    process.exit(1);
}

function runPart(part) {
    return new Promise(resolve => {
        const output = [], child = spawn(process.execPath, [...process.execArgv, TAP_OUTPUT, __filename, PART_FLAG, String(part)], {stdio: ["ignore", "pipe", "pipe"]});
        for (const stream of [child.stdout, child.stderr]) stream.on("data", bytes => output.push(bytes));
        child.on("error", error => resolve({output: `${error.stack}\n`, exitCode: null, signal: null}));
        child.on("close", (exitCode, signal) => resolve({output: Buffer.concat(output).toString("utf8"), exitCode, signal}));
    });
}

async function runEveryPart(partCount, atOnce) {
    const started = performance.now(), waiting = Array.from({length: partCount}, (_, part) => part), counts = [], problems = [];
    const runWaiting = async () => {
        for (let part = waiting.shift(); part !== undefined; part = waiting.shift()) {
            const outcome = await runPart(part), problem = problemOf(outcome), name = `part ${part + FIRST_PART_NUMBER} of ${partCount}`;
            process.stdout.write(`# ${name}\n${withoutSummary(outcome.output)}`);
            counts.push(countsOf(outcome.output));
            if (problem !== undefined) problems.push(`${name} ${problem}`);
        }
    };
    await Promise.all(Array.from({length: atOnce}, runWaiting));
    for (const line of summaryLines(totalOf(counts), performance.now() - started)) console.log(line);
    for (const problem of problems) console.error(problem);
    if (problems.length > 0) process.exitCode = 1;
}

const files = [...collect(src, []).sort(), ...collect(demo, []).sort(), ...collect(scripts, []).sort(), ...collect(tests, []).sort()];
if (files.length === 0) {
    console.error("no *.test.ts files found under src/, demo/, scripts/ or tests/");
    process.exit(1);
}
const partCount = partCountFor(files.length), part = numberAfter(PART_FLAG);
if (part !== undefined) for (const file of filesOfPart(files, part, partCount)) require(file);
else void runEveryPart(partCount, numberAfter(AT_ONCE_FLAG) || partsAtOnceOn({cores: os.availableParallelism(), memoryBytes: os.totalmem()}));
