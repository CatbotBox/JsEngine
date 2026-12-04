import type {IncomingHttpHeaders} from "http";
import type {Duplex} from "stream";
import {decodeCollabMessage, encodeCollabMessage, MAX_COLLAB_MESSAGE_BYTES} from "../project/collabProtocol";
import type {CollabMembership, CollabSessionJoin} from "../project/collabRoom";
import {acceptWebSocket, refuseUpgrade, WEBSOCKET_NORMAL_CLOSURE} from "./webSocketPeer";

const CONTENT_TYPE_HEADER = "content-type";
const PLAIN_TEXT = "text/plain; charset=utf-8";

export function joinOverWebSocket(headers: IncomingHttpHeaders, socket: Duplex, head: Buffer, join: CollabSessionJoin): void {
    let membership: CollabMembership | undefined;
    const peer = acceptWebSocket(headers, socket, {
        message: text => membership?.receive(decodeCollabMessage(text)),
        closed: () => membership?.leave(),
    }, MAX_COLLAB_MESSAGE_BYTES);
    if (peer === undefined) return;
    membership = join.room.join({
        send: message => peer.sendText(encodeCollabMessage(message)),
        close: reason => peer.close(WEBSOCKET_NORMAL_CLOSURE, reason),
    }, join.options);
    peer.start(head);
}

export async function refuseUpgradeWith(socket: Duplex, response: Response): Promise<void> {
    refuseUpgrade(socket, response.status, await response.text(), response.headers.get(CONTENT_TYPE_HEADER) ?? PLAIN_TEXT);
}
