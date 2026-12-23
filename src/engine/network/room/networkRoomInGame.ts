import type {NetworkClient} from "../networkClient";
import {NO_NETWORK_CONNECTION_ID} from "../networkConnection";
import type {NetworkLink} from "../networkLink";
import {NetworkMessageCodec} from "../networkMessageCodec";
import {NetworkMessageKind} from "../networkMessages";
import type {NetworkServer, NetworkServerConnection} from "../networkServer";
import {sendOrClose} from "./networkMessageLink";
import type {NetworkRoom, NetworkRoomJoinOptions, NetworkRoomMembership, NetworkRoomPeer} from "./networkRoom";
import type {NetworkRoomClient, NetworkRoomClientConnection} from "./networkRoomClient";
import {endMembership} from "./networkRoomConnections";

function peerOver(link: NetworkLink): NetworkRoomPeer {
    const codec = new NetworkMessageCodec();
    return {
        send: payload => sendOrClose(link, codec.encode({kind: NetworkMessageKind.GameMessage, payload})),
        close: () => link.close(),
    };
}

export function hostRoomInGame<Presence, Role extends string, Received, Sent>(
    server: NetworkServer,
    room: NetworkRoom<Presence, Role, Received, Sent>,
    joinOptionsOf: (connection: NetworkServerConnection) => NetworkRoomJoinOptions<Role>,
): void {
    if (server.gameMessages !== undefined) throw new Error("this NetworkServer's game messages already have handlers; it carries one room");
    if (server.connectionCount > 0) throw new Error("host the room before clients join this NetworkServer");
    const memberships = new Map<number, NetworkRoomMembership>();
    server.gameMessages = {
        joined: connection => void memberships.set(connection.id, room.join(peerOver(connection.link), joinOptionsOf(connection))),
        received: (connection, payload) => memberships.get(connection.id)?.receive(payload),
        left: (connection, reason) => {
            endMembership(memberships.get(connection.id), reason);
            memberships.delete(connection.id);
        },
    };
}

export function joinRoomInGame<Presence, Role extends string, Received, Greeting, Sent>(
    client: NetworkClient,
    member: NetworkRoomClient<Presence, Role, Received, Greeting, Sent>,
): void {
    if (client.gameMessages !== undefined) throw new Error("this NetworkClient's game messages already have handlers; it joins one room");
    if (client.connectionId !== NO_NETWORK_CONNECTION_ID) throw new Error("this NetworkClient has already joined a server; give it its room before that");
    let connection: NetworkRoomClientConnection | undefined;
    client.gameMessages = {
        joined: link => connection = member.connected(peerOver(link)),
        received: payload => connection?.receive(payload),
        disconnected: () => connection?.lost(),
    };
}
