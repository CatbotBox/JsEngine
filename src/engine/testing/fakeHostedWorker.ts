import type {HostedWorker, HostedWorkerFailureListener} from "../hostedWorlds/hostedWorld";

const NO_STOPS = 0;

export class FakeHostedWorker implements HostedWorker {
    public stops = NO_STOPS;
    private readonly frameListeners = new Set<() => void>();
    private readonly failureListeners = new Set<HostedWorkerFailureListener>();

    public get listenerCount(): number {
        return this.frameListeners.size + this.failureListeners.size;
    }

    public onFrame(listener: () => void): () => void {
        const entry = (): void => listener();
        this.frameListeners.add(entry);
        return () => {
            this.frameListeners.delete(entry);
        };
    }

    public onFailed(listener: HostedWorkerFailureListener): () => void {
        const entry: HostedWorkerFailureListener = error => listener(error);
        this.failureListeners.add(entry);
        return () => {
            this.failureListeners.delete(entry);
        };
    }

    public stop(): void {
        this.stops++;
    }

    public showFrame(): void {
        for (const listener of [...this.frameListeners]) listener();
    }

    public fail(error: Error): void {
        for (const listener of [...this.failureListeners]) listener(error);
    }
}
