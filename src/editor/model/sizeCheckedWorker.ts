import type {ProjectWorker} from "./projectWorker";

type MessageListener = (event: {readonly data: unknown}) => void;

export const MAX_MESSAGE_VALUES = 5_000_000;
export const TOO_LARGE_MESSAGE = "A message of the game is too large to read; it is dropped";

export function holdsReadableValues(message: unknown, mostValues: number = MAX_MESSAGE_VALUES): boolean {
    const open: object[] = typeof message === "object" && message !== null ? [message] : [];
    let values = open.length;
    for (let holder = open.pop(); holder !== undefined; holder = open.pop()) {
        if (Array.isArray(holder)) {
            values += holder.length;
            if (values > mostValues) return false;
            for (let index = 0; index < holder.length; index++) {
                const value = holder[index] as unknown;
                if (typeof value === "object" && value !== null) open.push(value);
            }
        } else if (Object.getPrototypeOf(holder) === Object.prototype) {
            for (const key in holder) {
                const value = (holder as Readonly<Record<string, unknown>>)[key];
                values++;
                if (typeof value === "object" && value !== null) open.push(value);
            }
            if (values > mostValues) return false;
        }
    }
    return true;
}

export class SizeCheckedWorker implements ProjectWorker {
    private readonly checked = new WeakMap<object, boolean>();
    private isReported = false;

    public constructor(private readonly worker: ProjectWorker) {
    }

    public postMessage(message: unknown, transfer: Transferable[] = []): void {
        this.worker.postMessage(message, transfer);
    }

    public addEventListener(type: "message", listener: MessageListener): void;
    public addEventListener(type: "error", listener: (event: {readonly message?: string}) => void): void;
    public addEventListener(type: "close", listener: () => void): void;
    public addEventListener(type: "message" | "error" | "close", listener: (event: never) => void): void {
        if (type === "message") this.worker.addEventListener(type, event => {
            if (this.readable(event)) (listener as MessageListener)(event);
        });
        else if (type === "close") this.worker.addEventListener(type, listener as () => void);
        else this.worker.addEventListener(type, listener as (event: {readonly message?: string}) => void);
    }

    public terminate(): void {
        this.worker.terminate();
    }

    private readable(event: {readonly data: unknown}): boolean {
        const known = this.checked.get(event);
        if (known !== undefined) return known;
        const isReadable = holdsReadableValues(event.data);
        this.checked.set(event, isReadable);
        if (!isReadable && !this.isReported) {
            this.isReported = true;
            console.warn(TOO_LARGE_MESSAGE);
        }
        return isReadable;
    }
}
