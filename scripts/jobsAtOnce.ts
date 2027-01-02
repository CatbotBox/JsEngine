import {readFileSync} from "fs";
import {availableParallelism, totalmem} from "os";
import {join} from "path";
import {CHECKS_FOLDER} from "./heavyJobQueue";

export interface Machine {
    readonly cores: number;
    readonly memoryBytes: number;
    readonly mostJobsOrNone?: number;
}

export const ONE_JOB = 1;
export const MOST_JOBS_FILE = join(CHECKS_FOLDER, "mostJobsAtOnce");
const MOST_JOBS_AT_ONCE = 4;
const CORES_PER_JOB = 2;
const MEMORY_BYTES_PER_JOB = 3 * 1024 ** 3;

export function mostJobsIn(file: string): number | undefined {
    try {
        const jobs = Number(readFileSync(file, "utf8"));
        return Number.isInteger(jobs) && jobs >= ONE_JOB ? jobs : undefined;
    } catch {
        return undefined;
    }
}

function thisMachine(): Machine {
    return {cores: availableParallelism(), memoryBytes: totalmem(), mostJobsOrNone: mostJobsIn(MOST_JOBS_FILE)};
}

export function jobsAtOnceOn({cores, memoryBytes, mostJobsOrNone = MOST_JOBS_AT_ONCE}: Machine = thisMachine()): number {
    return Math.max(ONE_JOB, Math.min(MOST_JOBS_AT_ONCE, mostJobsOrNone, Math.floor(cores / CORES_PER_JOB), Math.floor(memoryBytes / MEMORY_BYTES_PER_JOB)));
}

export async function eachAtOnce<Item>(items: readonly Item[], atOnce: number, work: (item: Item) => Promise<void>): Promise<void> {
    const waiting = [...items];
    const workWaiting = async (): Promise<void> => {
        for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await work(item);
    };
    await Promise.all(Array.from({length: atOnce}, workWaiting));
}
