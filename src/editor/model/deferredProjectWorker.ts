import type {ProjectWorker} from "./projectWorker";
import {errorText} from "../../engine/debugging/errorText";

type MessageListener = (event: {readonly data: unknown}) => void;
type ErrorListener = (event: {readonly message?: string}) => void;
type CloseListener = () => void;

interface QueuedMessage {
    readonly message: unknown;
    readonly transfer: Transferable[];
}

const NO_TRANSFER: Transferable[] = [];

function nothingToRelease(): void {
}

export class DeferredProjectWorker implements ProjectWorker {
    private spawned: ProjectWorker | undefined;
    private readonly queued: QueuedMessage[] = [];
    private readonly messageListeners: MessageListener[] = [];
    private readonly errorListeners: ErrorListener[] = [];
    private readonly closeListeners: CloseListener[] = [];
    private terminated = false;
    private failed = false;

    public constructor(spawning: Promise<ProjectWorker>, private readonly releaseAfterTerminating: () => void = nothingToRelease) {
        spawning.then(worker => this.spawnedAs(worker), error => this.failedToSpawn(errorText(error)));
    }

    public postMessage(message: unknown, transfer: Transferable[] = NO_TRANSFER): void {
        if (this.spawned !== undefined) this.spawned.postMessage(message, transfer);
        else if (!this.terminated && !this.failed) this.queued.push({message, transfer});
    }

    public addEventListener(type: "message", listener: MessageListener): void;
    public addEventListener(type: "error", listener: ErrorListener): void;
    public addEventListener(type: "close", listener: CloseListener): void;
    public addEventListener(type: "message" | "error" | "close", listener: MessageListener | ErrorListener | CloseListener): void {
        if (type === "message") {
            this.messageListeners.push(listener as MessageListener);
            this.spawned?.addEventListener("message", listener as MessageListener);
        } else if (type === "close") {
            this.closeListeners.push(listener as CloseListener);
            this.spawned?.addEventListener("close", listener as CloseListener);
        } else {
            this.errorListeners.push(listener as ErrorListener);
            this.spawned?.addEventListener("error", listener as ErrorListener);
        }
    }

    public terminate(): void {
        if (this.terminated) return;
        this.terminated = true;
        this.queued.length = 0;
        const spawned = this.spawned;
        if (spawned === undefined) return;
        spawned.terminate();
        this.releaseAfterTerminating();
    }

    private spawnedAs(worker: ProjectWorker): void {
        if (this.terminated) {
            worker.terminate();
            this.releaseAfterTerminating();
            return;
        }
        this.spawned = worker;
        for (const listener of this.messageListeners) worker.addEventListener("message", listener);
        for (const listener of this.errorListeners) worker.addEventListener("error", listener);
        for (const listener of this.closeListeners) worker.addEventListener("close", listener);
        for (const {message, transfer} of this.queued.splice(0)) worker.postMessage(message, transfer);
    }

    private failedToSpawn(text: string): void {
        if (this.terminated) return;
        this.failed = true;
        this.queued.length = 0;
        for (const listener of [...this.errorListeners]) listener({message: text});
    }
}
