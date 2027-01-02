import type {NetworkCloseReason} from "./networkCloseReason";

export interface NetworkTransportHandlers {
    opened(): void;
    received(message: Uint8Array): void;
    closed(reason: NetworkCloseReason, detail: string): void;
}

export interface NetworkTransportConnection {
    readonly clientAddressOrNone?: string;

    send(message: Uint8Array): void;
    close(): void;
}

export interface NetworkClientTransport {
    connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection;
}

export type NetworkTransportAcceptor = (connection: NetworkTransportConnection) => NetworkTransportHandlers;

export interface NetworkListener {
    readonly port: number;
    close(): void;
}

export interface NetworkServerTransport {
    listen(port: number, accept: NetworkTransportAcceptor): NetworkListener;
}
