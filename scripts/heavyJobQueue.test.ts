import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../src/engine/testing/harness";
import {bunExecutable, isRunning} from "../tests/support/childServers";
import {waitUntil} from "../tests/support/waiting";
import type {HeavyJobQueue} from "./heavyJobQueue";

const QUEUE_MODULE = join(__dirname, "heavyJobQueue.ts");
const SKIP_QUEUE_VARIABLE = "JSENGINE_SKIP_QUEUE";
const POLL_MS = 40;
const UNCHANGED_POLLS = 10;
const DROPPED_AFTER_MS = POLL_MS * UNCHANGED_POLLS;
const SHORT_JOB_MS = 200;
const ENDLESS_JOB_MS = 60000;
const LONGEST_RUN_MS = 1500;
const DEADLINE_MS = 20000;
const RAN = 0;
const FAILED = 1;

interface Job {
    readonly process: ChildProcess;
    readonly exitCode: Promise<number | null>;
    said(): string;
}

describe("heavy jobs of one machine", () => {
    let folder: string, queue: HeavyJobQueue, log: string;

    beforeEach(() => {
        folder = mkdtempSync(join(tmpdir(), "jsengine-queue-test-"));
        queue = {folder: join(folder, "queue"), pollMs: POLL_MS, unchangedPollsUntilDropped: UNCHANGED_POLLS};
        log = join(folder, "log");
        writeFileSync(log, "");
    });

    afterEach(() => rmSync(folder, {recursive: true, force: true}));

    const logged = (): string[] => readFileSync(log, "utf8").split("\n").filter(line => line.length > 0);

    const blockingJob = (name: string, ms: number): string[] => {
        const note = (word: string): string => `require("fs").appendFileSync(${JSON.stringify(log)}, "${word} ${name}\\n");`;
        return [bunExecutable(), "-e", `${note("start")} Bun.sleepSync(${ms}); ${note("end")}`];
    };

    const queued = (command: readonly string[]): string[] => [
        bunExecutable(), "--no-orphans", "-e", `import {runInTurn} from ${JSON.stringify(QUEUE_MODULE)}; process.exit(await runInTurn(${JSON.stringify(command)}, ${JSON.stringify(queue)}));`,
    ];

    const start = (command: readonly string[]): Job => {
        const [executable, ...args] = queued(command), env = {...process.env};
        delete env[SKIP_QUEUE_VARIABLE];
        const child = spawn(executable, args, {env, stdio: ["ignore", "ignore", "pipe"]});
        let said = "";
        child.stderr!.on("data", (bytes: Buffer) => said += bytes.toString());
        return {process: child, exitCode: new Promise(settle => child.on("close", settle)), said: () => said};
    };

    const started = (name: string): Promise<boolean> => waitUntil(() => logged().includes(`start ${name}`), DEADLINE_MS);

    test("take turns, also when the first blocks its process for longer than a silent ticket is kept", async () => {
        const first = start(blockingJob("first", DROPPED_AFTER_MS * 3));
        await started("first");
        const second = start(blockingJob("second", SHORT_JOB_MS));
        expect([await first.exitCode, await second.exitCode]).toEqual([RAN, RAN]);
        expect(logged()).toEqual(["start first", "end first", "start second", "end second"]);
        expect(second.said().includes(`of ${process.cwd()}, there since`)).toBe(true);
        expect(readdirSync(queue.folder)).toEqual([]);
    }, DEADLINE_MS);

    test("never overlap when several start at the same moment", async () => {
        const jobs = ["a", "b", "c", "d"].map(name => start(blockingJob(name, SHORT_JOB_MS)));
        await Promise.all(jobs.map(job => job.exitCode));
        const lines = logged();
        expect(lines.length).toBe(jobs.length * 2);
        expect(lines.filter((line, index) => index % 2 === 0 ? !line.startsWith("start") : line !== lines[index - 1].replace("start", "end"))).toEqual([]);
    }, DEADLINE_MS);

    test("go on after a killed holder, and after one whose process id now belongs to another program", async () => {
        const holder = start(blockingJob("killed", ENDLESS_JOB_MS));
        await started("killed");
        holder.process.kill("SIGKILL");
        await holder.exitCode;
        expect(readdirSync(queue.folder)).toEqual(["1"]);
        expect(await start(blockingJob("next", SHORT_JOB_MS)).exitCode).toBe(RAN);
        mkdirSync(queue.folder, {recursive: true});
        writeFileSync(join(queue.folder, "1"), JSON.stringify({processId: process.pid, checkout: "gone", command: "gone", since: 0}));
        expect(await start(blockingJob("last", SHORT_JOB_MS)).exitCode).toBe(RAN);
        expect(logged().slice(1)).toEqual(["start next", "end next", "start last", "end last"]);
    }, DEADLINE_MS);

    test("start their own heavy steps at once", async () => {
        expect(await start(queued(blockingJob("inner", SHORT_JOB_MS))).exitCode).toBe(RAN);
        expect(logged()).toEqual(["start inner", "end inner"]);
    }, DEADLINE_MS);

    test("end with everything they started when they run longer than the machine allows, and the next one runs", async () => {
        queue = {...queue, longestRunMsOrNone: LONGEST_RUN_MS};
        const processIdFile = join(folder, "processId");
        const [inner, ...innerArgs] = blockingJob("endless", ENDLESS_JOB_MS);
        const outer = `const child = require("child_process").spawn(${JSON.stringify(inner)}, ${JSON.stringify(innerArgs)}, {stdio: "ignore"}); require("fs").writeFileSync(${JSON.stringify(processIdFile)}, String(child.pid)); setInterval(() => {}, ${ENDLESS_JOB_MS});`;
        const endless = start([bunExecutable(), "-e", outer]);
        await started("endless");
        const next = start(blockingJob("next", SHORT_JOB_MS));
        expect([await endless.exitCode, await next.exitCode]).toEqual([FAILED, RAN]);
        expect(endless.said().includes("ran longer than")).toBe(true);
        expect(logged()).toEqual(["start endless", "start next", "end next"]);
        expect(await waitUntil(() => !isRunning(Number(readFileSync(processIdFile, "utf8"))), DEADLINE_MS)).toBe(true);
    }, DEADLINE_MS);

    test("end with their holder, which fails and gives its turn back", async () => {
        const holder = start(blockingJob("ended", ENDLESS_JOB_MS));
        await started("ended");
        holder.process.kill("SIGTERM");
        expect(await holder.exitCode).toBe(FAILED);
        expect(existsSync(join(queue.folder, "1"))).toBe(false);
        expect(logged()).toEqual(["start ended"]);
    }, DEADLINE_MS);
});
