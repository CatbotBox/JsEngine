import {NetworkLink} from "../network/networkLink";
import {NetworkMessageCodec} from "../network/networkMessageCodec";
import {NetworkMessageKind, NO_REPORTED_INPUT_MARGIN_TICKS, NO_REPORTED_INPUT_TICK} from "../network/networkMessages";
import type {NetworkMessage} from "../network/networkMessages";
import {memoryNetworkUrl} from "./memoryNetwork";
import type {NetworkSessions} from "./networkSessions";

const ANY_FREE_PORT = 0;
const NO_LATE_INPUTS = 0;

export interface HandDrivenServer {
    readonly url: string;
    readonly links: NetworkLink[];
}

export function handDrivenServer(sessions: NetworkSessions): HandDrivenServer {
    const links: NetworkLink[] = [];
    const listener = sessions.network.serverTransport.listen(ANY_FREE_PORT, connection => {
        const link = new NetworkLink(sessions.network.now);
        link.accept(connection);
        links.push(link);
        return link;
    });
    return {url: memoryNetworkUrl(listener.port), links};
}

export function sendMessage(link: NetworkLink, message: NetworkMessage): void {
    link.send(new NetworkMessageCodec().encode(message));
}

export function receivedMessages(link: NetworkLink): NetworkMessage[] {
    const codec = new NetworkMessageCodec();
    const messages: NetworkMessage[] = [];
    for (let payload = link.receive(); payload !== undefined; payload = link.receive()) messages.push(codec.decode(payload));
    return messages;
}

export function snapshotWithoutInputReport(payload: Uint8Array): NetworkMessage {
    return {
        kind: NetworkMessageKind.Snapshot,
        reportedInputTick: NO_REPORTED_INPUT_TICK,
        inputMarginTicks: NO_REPORTED_INPUT_MARGIN_TICKS,
        lateInputCount: NO_LATE_INPUTS,
        payload,
    };
}
