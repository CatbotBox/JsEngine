import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import type {WorldWorkerPage} from "./worldWorkerPage";
import type {HostCommandsMessage} from "./worldWorkerProtocol";

export type HostCommandHandler = (reader: HostCommandReader) => void;

export interface HostCommandRouter {
    handle(channel: string, handler: HostCommandHandler): () => void;
}

type RoutedPage = Pick<WorldWorkerPage, "onHostCommands">;

function isString(value: unknown): value is string {
    return typeof value === "string";
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
    return value instanceof ArrayBuffer;
}

class PageHostCommandRouter implements HostCommandRouter {
    private readonly handlers = new Map<string, HostCommandHandler>();
    private readonly reader = new HostCommandReader();

    public handle(channel: string, handler: HostCommandHandler): () => void {
        if (this.handlers.has(channel)) throw new Error(`The "${channel}" host command channel already has a handler on this page`);
        this.handlers.set(channel, handler);
        return () => {
            if (this.handlers.get(channel) === handler) this.handlers.delete(channel);
        };
    }

    public route(message: HostCommandsMessage): void {
        if (!message.channels.every(isString) || !message.payloads.every(isArrayBuffer)) {
            console.error("A host commands message named a channel that is not a string or carried a payload that is not an ArrayBuffer; it is dropped");
            return;
        }
        const reader = this.reader;
        reader.reset(message);
        while (reader.next()) {
            const handler = this.handlers.get(reader.channel);
            if (handler === undefined) continue;
            try {
                handler(reader);
            } catch (error) {
                console.error(error);
            }
        }
    }
}

const routers = new WeakMap<RoutedPage, PageHostCommandRouter>();

export function hostCommandRouterOf(page: RoutedPage): HostCommandRouter {
    const known = routers.get(page);
    if (known !== undefined) return known;
    const router = new PageHostCommandRouter();
    routers.set(page, router);
    page.onHostCommands(message => router.route(message));
    return router;
}
