import {spawn} from "child_process";
import type {ChildProcessWithoutNullStreams} from "child_process";
import {createInterface} from "readline";

export const WORKER_FLAG = "--worker";

const RESULT_PREFIX = "RESULT ";
const LINE_BREAK = "\n";
const UNLIMITED_JOBS = Number.POSITIVE_INFINITY;

export async function serveJobs<Job, Result>(play: (job: Job) => Promise<Result>): Promise<void> {
    const lines = createInterface({input: process.stdin});
    for await (const line of lines) {
        if (line.trim() === "") continue;
        const result = await play(JSON.parse(line) as Job);
        process.stdout.write(RESULT_PREFIX + JSON.stringify(result) + LINE_BREAK);
    }
}

function startWorker(script: string): ChildProcessWithoutNullStreams {
    return spawn(process.execPath, [script, WORKER_FLAG], {stdio: ["pipe", "pipe", "pipe"]});
}

export function runJobs<Job, Result>(script: string, jobs: readonly Job[], workerCount: number, onResult: (result: Result) => void, jobsPerProcess: number = UNLIMITED_JOBS): Promise<Result[]> {
    const results: Result[] = [];
    let next = 0;
    const workInOneProcess = () => new Promise<void>((done, fail) => {
        const worker = startWorker(script);
        let sent = 0;
        const sendNext = () => {
            if (next >= jobs.length || sent >= jobsPerProcess) {
                worker.stdin.end();
                return;
            }
            sent++;
            worker.stdin.write(JSON.stringify(jobs[next++]) + LINE_BREAK);
        };
        createInterface({input: worker.stdout}).on("line", line => {
            if (!line.startsWith(RESULT_PREFIX)) {
                process.stderr.write(line + LINE_BREAK);
                return;
            }
            const result = JSON.parse(line.slice(RESULT_PREFIX.length)) as Result;
            results.push(result);
            onResult(result);
            sendNext();
        });
        createInterface({input: worker.stderr}).on("line", line => process.stderr.write(line + LINE_BREAK));
        worker.on("error", fail);
        worker.on("exit", code => code === 0 ? done() : fail(new Error(`a balance worker exited with code ${code}`)));
        sendNext();
    });
    const lane = async () => {
        while (next < jobs.length) await workInOneProcess();
    };
    return Promise.all(Array.from({length: Math.min(workerCount, jobs.length)}, lane)).then(() => results);
}
