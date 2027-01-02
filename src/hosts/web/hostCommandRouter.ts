import {HostCommandReader} from "../../engine/hostCommands/hostCommandReader";
import type {HostCommandReply} from "../../engine/hostCommands/hostCommandReply";
import {HOST_COMMAND_SCOPE_OPCODES, HOST_COMMAND_SCOPES_CHANNEL_NAME, hostedChannelOf, hostedScopeOrNone, isWithinScope, outermostScopeOrNone, scopedChannelName} from "../../engine/hostCommands/hostCommandScopeNames";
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

export const MAX_SCOPES_PER_GAME = 16;

function scopesOfGame(scopes: ReadonlyMap<string, ScopedHostCommandHandler>, scope: string): number {
    const game = outermostScopeOrNone(scope) ?? scope;
    return [...scopes.keys()].filter(open => (outermostScopeOrNone(open) ?? open) === game).length;
}

class PageHostCommandRouter implements HostCommandRouter {
    private readonly routes = new Map<string, ChannelRoute>();
    private readonly reader = new HostCommandReader();
    private readonly warnings = new Set<string>();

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
        const reader = this.reader;
        try {
            reader.reset(message);
        } catch (error) {
            console.error(error);
            return;
        }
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
        if (scopesOfGame(route.scopes, scope) >= MAX_SCOPES_PER_GAME) {
            this.warnOnce(`A game asked for more than ${MAX_SCOPES_PER_GAME} "${channel}" players of its own; the others stay silent`);
            return undefined;
        }
        const opened = route.openScopeOrNone(reply => this.page.replyToHostCommands({...reply, channel: scopedChannelName(channel, scope)}));
        route.scopes.set(scope, opened);
        return opened;
    }

    private warnOnce(text: string): void {
        if (this.warnings.has(text)) return;
        this.warnings.add(text);
        console.warn(text);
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
