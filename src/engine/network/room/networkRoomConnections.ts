import {NetworkCloseReason} from "../networkCloseReason";
import type {NetworkClientTransport, NetworkTransportAcceptor} from "../networkTransport";
import {NetworkMessageLink} from "./networkMessageLink";
import type {NetworkMessageLinkOptions} from "./networkMessageLink";
import type {NetworkRoom, NetworkRoomJoinOptions, NetworkRoomMembership} from "./networkRoom";
import type {NetworkRoomClient, NetworkRoomClientConnection} from "./networkRoomClient";

const LOSSES: ReadonlySet<NetworkCloseReason> = new Set([NetworkCloseReason.TimedOut, NetworkCloseReason.TransportError]);

export function endMembership(membership: NetworkRoomMembership | undefined, reason: NetworkCloseReason): void {
    if (LOSSES.has(reason)) membership?.lost();
    else membership?.leave();
}

export function roomAcceptor<Presence, Role extends string, Received, Sent>(
    room: NetworkRoom<Presence, Role, Received, Sent>,
    options: NetworkRoomJoinOptions<Role>,
    linkOptions: NetworkMessageLinkOptions = {},
): NetworkTransportAcceptor {
    return connection => {
        let membership: NetworkRoomMembership | undefined;
        const link: NetworkMessageLink = NetworkMessageLink.accept(connection, {
            opened: () => membership = room.join({send: payload => link.send(payload), close: () => link.close()}, options),
            received: payload => membership?.receive(payload),
            closed: reason => endMembership(membership, reason),
        }, linkOptions);
        return link;
    };
}

export function connectToRoom<Presence, Role extends string, Received, Greeting, Sent>(
    client: NetworkRoomClient<Presence, Role, Received, Greeting, Sent>,
    transport: NetworkClientTransport,
    url: string,
    closed: (reason: NetworkCloseReason, detail: string) => void,
    linkOptions: NetworkMessageLinkOptions = {},
): NetworkMessageLink {
    let connection: NetworkRoomClientConnection | undefined;
    const link: NetworkMessageLink = NetworkMessageLink.connect(transport, url, {
        opened: () => connection = client.connected({send: payload => link.send(payload), close: () => link.close()}),
        received: payload => connection?.receive(payload),
        closed: (reason, detail) => {
            connection?.lost();
            closed(reason, detail);
        },
    }, linkOptions);
    return link;
}
