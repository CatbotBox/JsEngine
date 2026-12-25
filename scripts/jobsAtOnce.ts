import {availableParallelism, totalmem} from "os";

export interface Machine {
    readonly cores: number;
    readonly memoryBytes: number;
}

const ONE_JOB = 1;
const MOST_JOBS_AT_ONCE = 4;
const CORES_PER_JOB = 2;
const MEMORY_BYTES_PER_JOB = 3 * 1024 ** 3;

function thisMachine(): Machine {
    return {cores: availableParallelism(), memoryBytes: totalmem()};
}

export function jobsAtOnceOn({cores, memoryBytes}: Machine = thisMachine()): number {
    return Math.max(ONE_JOB, Math.min(MOST_JOBS_AT_ONCE, Math.floor(cores / CORES_PER_JOB), Math.floor(memoryBytes / MEMORY_BYTES_PER_JOB)));
}

export async function eachAtOnce<Item>(items: readonly Item[], atOnce: number, work: (item: Item) => Promise<void>): Promise<void> {
    const waiting = [...items];
    const workWaiting = async (): Promise<void> => {
        for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) await work(item);
    };
    await Promise.all(Array.from({length: atOnce}, workWaiting));
}
