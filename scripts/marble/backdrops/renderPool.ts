import {CHANNELS, PICTURE_HEIGHT, PICTURE_WIDTH} from "./picture";

export interface RowJob {
    readonly worldIndex: number;
    readonly row: number;
    readonly samples: number;
}

export interface RowResult {
    readonly worldIndex: number;
    readonly row: number;
    readonly pixels: Float32Array;
}

const WORKERS = 2;
const WORKER_URL = new URL("./renderWorker.ts", import.meta.url);

export function renderedLight(worldIndexes: readonly number[], samples: number): Promise<Map<number, Float32Array>> {
    const jobs = worldIndexes.flatMap(worldIndex => Array.from({length: PICTURE_HEIGHT}, (_, row): RowJob => ({worldIndex, row, samples})));
    const pictures = new Map(worldIndexes.map(worldIndex => [worldIndex, new Float32Array(PICTURE_WIDTH * PICTURE_HEIGHT * CHANNELS)]));
    const workers = Array.from({length: WORKERS}, () => new Worker(WORKER_URL));
    return new Promise((resolve, reject) => {
        let nextJob = 0, finishedJobs = 0;
        const assign = (worker: Worker): void => {
            if (nextJob < jobs.length) worker.postMessage(jobs[nextJob++]);
        };
        const stop = (): void => workers.forEach(worker => worker.terminate());
        for (const worker of workers) {
            worker.onmessage = (event: MessageEvent<RowResult>) => {
                const {worldIndex, row, pixels} = event.data;
                pictures.get(worldIndex)?.set(pixels, row * PICTURE_WIDTH * CHANNELS);
                assign(worker);
                if (++finishedJobs < jobs.length) return;
                stop();
                resolve(pictures);
            };
            worker.onerror = event => {
                stop();
                reject(new Error(event.message));
            };
            assign(worker);
        }
    });
}
