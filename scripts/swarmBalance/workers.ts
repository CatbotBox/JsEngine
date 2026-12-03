import {spawn} from "child_process";
import type {ChildProcessWithoutNullStreams} from "child_process";
import {createInterface} from "readline";
import type {RunJob, RunResult} from "./runTypes";
import {playRun} from "./run";

export const WORKER_FLAG = "--worker";

const RESULT_PREFIX = "RESULT ";
const LINE_BREAK = "\n";

export async function serveJobs(): Promise<void> {
    const lines = createInterface({input: process.stdin});
    for await (const line of lines) {
        if (line.trim() === "") continue;
        const result = await playRun(JSON.parse(line) as RunJob);
        process.stdout.write(RESULT_PREFIX + JSON.stringify(result) + LINE_BREAK);
    }
}

function startWorker(script: string): ChildProcessWithoutNullStreams {
    return spawn(process.execPath, [script, WORKER_FLAG], {stdio: ["pipe", "pipe", "pipe"]});
}

export function runJobs(script: string, jobs: readonly RunJob[], workerCount: number, onResult: (result: RunResult) => void): Promise<RunResult[]> {
    const results: RunResult[] = [];
    let next = 0;
    const work = (worker: ChildProcessWithoutNullStreams) => new Promise<void>((done, fail) => {
        const sendNext = () => {
            if (next >= jobs.length) {
                worker.stdin.end();
                return;
            }
            worker.stdin.write(JSON.stringify(jobs[next++]) + LINE_BREAK);
        };
        createInterface({input: worker.stdout}).on("line", line => {
            if (!line.startsWith(RESULT_PREFIX)) {
                process.stderr.write(line + LINE_BREAK);
                return;
            }
            const result = JSON.parse(line.slice(RESULT_PREFIX.length)) as RunResult;
            results.push(result);
            onResult(result);
            sendNext();
        });
        createInterface({input: worker.stderr}).on("line", line => process.stderr.write(line + LINE_BREAK));
        worker.on("error", fail);
        worker.on("exit", code => code === 0 ? done() : fail(new Error(`a balance worker exited with code ${code}`)));
        sendNext();
    });
    const workers = Array.from({length: Math.min(workerCount, jobs.length)}, () => work(startWorker(script)));
    return Promise.all(workers).then(() => results);
}
