import {NetworkCloseReason} from "../networkCloseReason";
import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "../networkLink";
import type {NetworkLinkSettings} from "../networkLink";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../networkTransport";

export interface NetworkMessageLinkHandlers {
    opened(): void;
    received(payload: Uint8Array): void;
    closed(reason: NetworkCloseReason, detail: string): void;
}

export type Repeat = (action: () => void, intervalMs: number) => () => void;

export interface NetworkMessageLinkOptions {
    readonly settings?: NetworkLinkSettings;
    readonly nowMs?: () => number;
    readonly repeat?: Repeat;
}

function repeatOnTimer(action: () => void, intervalMs: number): () => void {
    const timer = setInterval(action, intervalMs);
    return () => clearInterval(timer);
}

export function sendOrClose(link: NetworkLink, payload: Uint8Array): void {
    if (link.state !== NetworkLinkState.Open) return;
    if (payload.length <= link.maxPayloadBytes) link.send(payload);
    else link.closeWith(NetworkCloseReason.MessageTooLarge, `a ${payload.length}-byte message is above the ${link.maxPayloadBytes}-byte cap`);
}

export class NetworkMessageLink implements NetworkTransportHandlers {
    private readonly link: NetworkLink;
    private readonly stopUpdates: () => void;
    private finished = false;

    private constructor(private readonly handlers: NetworkMessageLinkHandlers, options: NetworkMessageLinkOptions) {
        const settings = options.settings ?? DEFAULT_NETWORK_LINK_SETTINGS;
        this.link = new NetworkLink(options.nowMs ?? (() => performance.now()), settings);
        this.stopUpdates = (options.repeat ?? repeatOnTimer)(() => this.update(), settings.pingIntervalMs);
    }

    public static connect(transport: NetworkClientTransport, url: string, handlers: NetworkMessageLinkHandlers, options: NetworkMessageLinkOptions = {}): NetworkMessageLink {
        const own = new NetworkMessageLink(handlers, options);
        own.link.connect({connect: address => transport.connect(address, own)}, url);
        return own;
    }

    public static accept(connection: NetworkTransportConnection, handlers: NetworkMessageLinkHandlers, options: NetworkMessageLinkOptions = {}): NetworkMessageLink {
        const own = new NetworkMessageLink(handlers, options);
        own.link.accept(connection);
        return own;
    }

    public send(payload: Uint8Array): void {
        sendOrClose(this.link, payload);
        this.reportIfClosed();
    }

    public close(): void {
        this.finish();
        this.link.close();
    }

    public opened(): void {
        this.link.opened();
        if (this.link.state === NetworkLinkState.Open) this.handlers.opened();
    }

    public received(frame: Uint8Array): void {
        this.link.received(frame);
        for (let payload = this.link.receive(); payload !== undefined && !this.finished; payload = this.link.receive()) this.handlers.received(payload);
        this.reportIfClosed();
    }

    public closed(reason: NetworkCloseReason, detail: string): void {
        this.link.closed(reason, detail);
        this.reportIfClosed();
    }

    private update(): void {
        this.link.update();
        this.reportIfClosed();
    }

    private reportIfClosed(): void {
        const reason = this.link.closeReason;
        if (this.finished || reason === undefined) return;
        this.finish();
        this.handlers.closed(reason, this.link.closeDetail);
    }

    private finish(): void {
        this.finished = true;
        this.stopUpdates();
    }
}
