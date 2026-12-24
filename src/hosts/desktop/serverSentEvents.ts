export const SERVER_SENT_EVENT_HEARTBEAT_MS = 5000;
export const MAX_UNREAD_EVENT_BYTES = 16 * 1024 * 1024;

const EVENT_STREAM_HEADERS: Readonly<Record<string, string>> = {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-store",
};
const HEARTBEAT_COMMENT = ": keepalive\n\n";
const CONNECTED_COMMENT = ": connected\n\n";

interface Subscriber {
    readonly groupOrNone: string | undefined;

    write(text: string): boolean;
    close(): void;
}

export interface ServerSentEventChannelOptions {
    readonly onFirstSubscriber?: () => void;
    readonly onLastUnsubscribed?: () => void;
    readonly onSubscriberCountChanged?: (count: number) => void;
    readonly maxUnreadBytes?: number;
}

export function serverSentEventText(event: string, data: unknown): string {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export class ServerSentEventChannel {
    private readonly subscribers = new Set<Subscriber>();
    private heartbeat: ReturnType<typeof setInterval> | undefined;

    public constructor(private readonly options: ServerSentEventChannelOptions = {}) {
    }

    public get subscriberCount(): number {
        return this.subscribers.size;
    }

    public respond(request: Request, headers: Readonly<Record<string, string>>, groupOrNone?: string): Response {
        const encoder = new TextEncoder();
        const maxUnreadBytes = this.options.maxUnreadBytes ?? MAX_UNREAD_EVENT_BYTES;
        let subscriber: Subscriber | undefined;
        const stream = new ReadableStream<Uint8Array>({
            start: controller => {
                const own: Subscriber = {
                    groupOrNone,
                    write: text => {
                        try {
                            const bytes = encoder.encode(text);
                            if (bytes.length > (controller.desiredSize ?? 0)) throw new Error(`more than ${maxUnreadBytes} bytes of events wait to be read`);
                            controller.enqueue(bytes);
                            return true;
                        } catch (error) {
                            this.remove(own);
                            controller.error(error);
                            return false;
                        }
                    },
                    close: () => {
                        try {
                            controller.close();
                        } catch {
                            return;
                        }
                    },
                };
                subscriber = own;
                if (own.write(CONNECTED_COMMENT)) this.add(own);
            },
            cancel: () => {
                if (subscriber !== undefined) this.remove(subscriber);
            },
        }, {highWaterMark: maxUnreadBytes, size: chunk => chunk!.length});
        request.signal?.addEventListener("abort", () => {
            if (subscriber !== undefined) this.remove(subscriber);
        });
        return new Response(stream, {headers: {...headers, ...EVENT_STREAM_HEADERS}});
    }

    public send(event: string, data: unknown, groupOrAll?: string): void {
        const text = serverSentEventText(event, data);
        for (const subscriber of this.subscribersIn(groupOrAll)) subscriber.write(text);
    }

    public close(groupOrAll?: string): void {
        for (const subscriber of this.subscribersIn(groupOrAll)) {
            this.remove(subscriber);
            subscriber.close();
        }
    }

    private subscribersIn(groupOrAll: string | undefined): readonly Subscriber[] {
        return [...this.subscribers].filter(({groupOrNone}) => groupOrAll === undefined || groupOrNone === groupOrAll);
    }

    private add(subscriber: Subscriber): void {
        this.subscribers.add(subscriber);
        if (this.subscribers.size === 1) {
            this.heartbeat = setInterval(() => {
                for (const each of [...this.subscribers]) each.write(HEARTBEAT_COMMENT);
            }, SERVER_SENT_EVENT_HEARTBEAT_MS);
            this.options.onFirstSubscriber?.();
        }
        this.options.onSubscriberCountChanged?.(this.subscribers.size);
    }

    private remove(subscriber: Subscriber): void {
        if (!this.subscribers.delete(subscriber)) return;
        if (this.subscribers.size === 0) {
            if (this.heartbeat !== undefined) clearInterval(this.heartbeat);
            this.heartbeat = undefined;
            this.options.onLastUnsubscribed?.();
        }
        this.options.onSubscriberCountChanged?.(this.subscribers.size);
    }
}
