import {spawnSync} from "child_process";
import {appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "fs";
import {basename, join, relative, resolve} from "path";
import {expect, finishTest, log, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {typicalCliJobs} from "../support/typicalCliJobs";
import type {CliJob, CliStep} from "../support/typicalCliJobs";

const ROOT = resolve(__dirname, "..", "..");
const CLI = join(ROOT, "src", "toolchain", "cli.ts");
const LENGTHS_FILE = join(ROOT, "tests", "baselines", "cliOutputLengths.json");
const UPDATE_FLAG = "--update-baseline";
const PRINT_FLAG = "--print";
const FIXTURE_PARENT = "dist";
const FIXTURE_PREFIX = "cli-";
const LEFT_OUT_OF_THE_COPY: ReadonlySet<string> = new Set([".jsengine", "generated", "node_modules"]);
const COMMAND_TIMEOUT_MS = 180_000;
const INHERITED_NO_ORPHANS_VARIABLE = "BUN_FEATURE_FLAG_NO_ORPHANS";
const ALLOWED_GROWTH = 1.15;
const ALLOWED_EXTRA_CHARACTERS = 60;
const JSON_INDENT = 2;
const FIXTURE_REMOVAL_RETRIES = 5;

interface JobLength {
    readonly before: number | null;
    readonly characters: number;
}

type JobLengths = Readonly<Record<string, JobLength>>;

function copyOfDemo(name: string, folder: string): string {
    const copy = join(folder, name);
    cpSync(join(ROOT, "demo", name), copy, {recursive: true, filter: source => !LEFT_OUT_OF_THE_COPY.has(basename(source))});
    return relative(ROOT, copy).replace(/\\/g, "/");
}

function outputOf({args, exitCode, shows}: CliStep): string {
    const run = spawnSync(process.execPath, [CLI, ...args], {cwd: ROOT, encoding: "utf8", timeout: COMMAND_TIMEOUT_MS, env: {...process.env, [INHERITED_NO_ORPHANS_VARIABLE]: undefined}});
    const output = (run.stdout ?? "") + (run.stderr ?? "");
    const missing = shows.filter(text => !output.includes(text));
    const problem = run.status === exitCode && missing.length === 0 ? "" : ` (exit ${run.status}, lacks ${JSON.stringify(missing)}): ${output}`;
    expect(problem.length === 0, `${output.length} characters: jsengine ${args.join(" ")}${problem}`);
    if (process.argv.includes(PRINT_FLAG)) log(output);
    return output;
}

function charactersOf({steps, brokenBy}: CliJob): number {
    const original = brokenBy === undefined ? undefined : readFileSync(join(ROOT, brokenBy.file), "utf8");
    if (brokenBy !== undefined) appendFileSync(join(ROOT, brokenBy.file), brokenBy.added);
    try {
        return steps.reduce((sum, step) => sum + outputOf(step).length, 0);
    } finally {
        if (brokenBy !== undefined && original !== undefined) writeFileSync(join(ROOT, brokenBy.file), original);
    }
}

function checkLengths(jobs: readonly CliJob[], known: JobLengths): void {
    const measured: Record<string, JobLength> = {};
    for (const job of jobs) {
        log(`--- ${job.name}`);
        const characters = charactersOf(job), recorded = known[job.name];
        measured[job.name] = {before: recorded?.before ?? null, characters};
        if (process.argv.includes(UPDATE_FLAG)) continue;
        const most = recorded === undefined ? 0 : Math.round(recorded.characters * ALLOWED_GROWTH) + ALLOWED_EXTRA_CHARACTERS;
        expect(characters <= most, `${job.name}: ${characters} characters, at most ${most} (if the longer output is worth it, run this file with ${UPDATE_FLAG})`);
    }
    if (process.argv.includes(UPDATE_FLAG)) writeFileSync(LENGTHS_FILE, JSON.stringify(measured, null, JSON_INDENT) + "\n");
}

function main(): void {
    if (skippedWithoutProjectBuilds()) return;
    mkdirSync(join(ROOT, FIXTURE_PARENT), {recursive: true});
    const folder = mkdtempSync(join(ROOT, FIXTURE_PARENT, FIXTURE_PREFIX));
    const marble = copyOfDemo("marble", folder), demo2d = copyOfDemo("2d", folder);
    try {
        checkLengths(typicalCliJobs({marble, demo2d}), JSON.parse(readFileSync(LENGTHS_FILE, "utf8")) as JobLengths);
    } finally {
        spawnSync(process.execPath, [CLI, "world", "stop", "--project", demo2d], {cwd: ROOT});
        rmSync(folder, {recursive: true, force: true, maxRetries: FIXTURE_REMOVAL_RETRIES});
    }
    finishTest("command line output length checks");
}

main();
