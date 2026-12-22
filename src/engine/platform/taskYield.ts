const NEXT_TASK_DELAY_MS = 0;

export interface TaskYield {
    schedule(task: () => void): void;
    cancel(): void;
}

interface MessagePortLike {
    onmessage: (() => void) | null;
    postMessage(message: undefined): void;
    close(): void;
}

interface MessageChannelLike {
    readonly port1: MessagePortLike;
    readonly port2: MessagePortLike;
}

export interface TaskYieldHost {
    setTimeout(task: () => void, delayMs: number): unknown;
    clearTimeout(handle: unknown): void;
    readonly setImmediate?: (task: () => void) => unknown;
    readonly clearImmediate?: (handle: unknown) => void;
    readonly MessageChannel?: new () => MessageChannelLike;
}

export function createTaskYield(host: TaskYieldHost): TaskYield {
    const {setImmediate, clearImmediate, MessageChannel} = host;
    if (setImmediate !== undefined && clearImmediate !== undefined) {
        let handle: unknown;
        return {
            schedule: task => {
                handle = setImmediate(task);
            },
            cancel: () => clearImmediate(handle),
        };
    }
    if (MessageChannel !== undefined) {
        const channel = new MessageChannel();
        let pending: (() => void) | undefined;
        channel.port1.onmessage = () => pending?.();
        return {
            schedule: task => {
                pending = task;
                channel.port2.postMessage(undefined);
            },
            cancel: () => {
                pending = undefined;
                channel.port1.onmessage = null;
                channel.port1.close();
                channel.port2.close();
            },
        };
    }
    let handle: unknown;
    return {
        schedule: task => {
            handle = host.setTimeout(task, NEXT_TASK_DELAY_MS);
        },
        cancel: () => host.clearTimeout(handle),
    };
}
