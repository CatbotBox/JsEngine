import type {WorkerFactory} from "../../engine/platform/platform";
import {WORKER_ENTRY_POINT} from "../../engine/platform/platform";

interface NodeWorker {
    postMessage(message: unknown, transfer?: readonly ArrayBuffer[]): void;
    on(event: "message" | "error", listener: (value: unknown) => void): void;
    terminate(): unknown;
    unref(): void;
}

interface NodeWorkerThreads {
    readonly Worker: new (source: string, options: {eval: true, workerData: unknown}) => NodeWorker;
}

const NODE_WORKER_BOOTSTRAP = `
{
    const host = require("worker_threads");
    ${WORKER_ENTRY_POINT}(host.workerData, {
        postMessage: (message, transfer) => host.parentPort.postMessage(message, transfer),
        onMessage: (callback) => host.parentPort.on("message", callback),
    });
}
`;

export function createNodeWorkers(): WorkerFactory {
    return {
        spawn(source: string, data: unknown) {
            const {Worker} = require("worker_threads") as NodeWorkerThreads;
            const worker = new Worker(source + NODE_WORKER_BOOTSTRAP, {eval: true, workerData: data});
            return {
                postMessage(message: unknown, transfer?: readonly ArrayBuffer[]): void {
                    worker.postMessage(message, transfer);
                },
                onMessage(callback: (message: unknown) => void): void {
                    worker.on("message", callback);
                },
                onError(callback: (error: unknown) => void): void {
                    worker.on("error", callback);
                },
                terminate(): void {
                    void worker.terminate();
                },
                unref(): void {
                    worker.unref();
                },
            };
        },
    };
}
