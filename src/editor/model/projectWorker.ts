export interface ProjectWorker {
    postMessage(message: unknown, transfer: Transferable[]): void;
    postMessage(message: unknown): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
    addEventListener(type: "error", listener: (event: {readonly message?: string}) => void): void;
    addEventListener(type: "close", listener: () => void): void;
    terminate(): void;
}

export type ProjectWorkerFactory = (url: string) => ProjectWorker;
