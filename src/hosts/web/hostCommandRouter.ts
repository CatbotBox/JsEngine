import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import type {HostCommandReply} from "../../engine/hostCommands/hostCommandReply";
import {HOST_COMMAND_SCOPE_OPCODES, HOST_COMMAND_SCOPES_CHANNEL_NAME, hostedChannelOf, hostedScopeOrNone, isWithinScope, scopedChannelName} from "../../engine/hostCommands/hostCommandScopeNames";
import type {WorldWorkerPage} from "./worldWorkerPage";
import type {HostCommandsMessage} from "./worldWorkerProtocol";

export type HostCommandHandler = (reader: HostCommandReader) => void;

export type HostCommandAnswer = Omit<HostCommandReply, "channel">;

export type HostCommandReplier = (answer: HostCommandAnswer) => void;

export interface ScopedHostCommandHandler {
    play(reader: HostCommandReader): void;
    close(): void;
}

export type HostCommandScopeOpener = (reply: HostCommandReplier) => ScopedHostCommandHandler;

export interface HostCommandRouter {
    handle(channel: string, handler: HostCommandHandler, openScope?: HostCommandScopeOpener): () => void;
}

export type RoutedPage = Pick<WorldWorkerPage, "onHostCommands" | "replyToHostCommands">;

interface ChannelRoute {
    readonly handler: HostCommandHandler;
    readonly openScopeOrNone: HostCommandScopeOpener | undefined;
    readonly scopes: Map<string, ScopedHostCommandHandler>;
}

function isString(value: unknown): value is string {
    return typeof value === "string";
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
    return value instanceof ArrayBuffer;
}

class PageHostCommandRouter implements HostCommandRouter {
    private readonly routes = new Map<string, ChannelRoute>();
    private readonly reader = new HostCommandReader();

    public constructor(private readonly page: RoutedPage) {
    }

    public handle(channel: string, handler: HostCommandHandler, openScope?: HostCommandScopeOpener): () => void {
        if (this.routes.has(channel)) throw new Error(`The "${channel}" host command channel already has a handler on this page`);
        const route: ChannelRoute = {handler, openScopeOrNone: openScope, scopes: new Map()};
        this.routes.set(channel, route);
        return () => {
            if (this.routes.get(channel) === route) this.routes.delete(channel);
            for (const scoped of route.scopes.values()) scoped.close();
            route.scopes.clear();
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
            try {
                this.play(reader);
            } catch (error) {
                console.error(error);
            }
        }
    }

    private play(reader: HostCommandReader): void {
        const channel = hostedChannelOf(reader.channel), scope = hostedScopeOrNone(reader.channel);
        if (scope === undefined) {
            this.routes.get(channel)?.handler(reader);
        } else if (channel === HOST_COMMAND_SCOPES_CHANNEL_NAME) {
            if (reader.opcode === HOST_COMMAND_SCOPE_OPCODES.close) this.closeScope(scope);
        } else {
            this.scopedHandler(channel, scope)?.play(reader);
        }
    }

    private scopedHandler(channel: string, scope: string): ScopedHostCommandHandler | undefined {
        const route = this.routes.get(channel);
        if (route?.openScopeOrNone === undefined) return undefined;
        const open = route.scopes.get(scope);
        if (open !== undefined) return open;
        const opened = route.openScopeOrNone(reply => this.page.replyToHostCommands({...reply, channel: scopedChannelName(channel, scope)}));
        route.scopes.set(scope, opened);
        return opened;
    }

    private closeScope(closed: string): void {
        for (const {scopes} of this.routes.values()) {
            for (const [scope, scoped] of scopes) {
                if (!isWithinScope(scope, closed)) continue;
                scopes.delete(scope);
                scoped.close();
            }
        }
    }
}

const routers = new WeakMap<RoutedPage, PageHostCommandRouter>();

export function hostCommandRouterOf(page: RoutedPage): HostCommandRouter {
    const known = routers.get(page);
    if (known !== undefined) return known;
    const router = new PageHostCommandRouter(page);
    routers.set(page, router);
    page.onHostCommands(message => router.route(message));
    return router;
}
