import type {BrowserWorker, BrowserWorkerHost} from "./browserWorkers";

export class FakeBrowserWorker implements BrowserWorker {
    public static readonly created: FakeBrowserWorker[] = [];
    public readonly posted: unknown[][] = [];
    public terminated = false;
    private readonly listeners = new Map<string, ((event: never) => void)[]>();

    public constructor(public readonly url: string) {
        FakeBrowserWorker.created.push(this);
    }

    public postMessage(...args: unknown[]): void {
        this.posted.push(args);
    }

    public addEventListener(type: string, listener: (event: never) => void): void {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type)!.push(listener);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public fire(type: string, event: object): void {
        for (const listener of this.listeners.get(type) ?? []) listener(event as never);
    }
}

class FakeBlob {
    public constructor(public readonly parts: readonly string[], public readonly options: {readonly type: string}) {
    }
}

export function fakeBrowserHost(extra: BrowserWorkerHost = {}): BrowserWorkerHost & {readonly blobs: FakeBlob[]} {
    const blobs: FakeBlob[] = [];
    return {
        Worker: FakeBrowserWorker,
        Blob: FakeBlob,
        URL: {
            createObjectURL(blob: unknown): string {
                blobs.push(blob as FakeBlob);
                return `blob:${blobs.length}`;
            },
        },
        blobs,
        ...extra,
    };
}
