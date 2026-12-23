import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import type {CollabJoinOptions, CollabRoom} from "./collabRoom";

export const LINK_DROPPED = "the connection to the project server dropped";
export const LINK_UNREACHABLE = "the project server cannot be reached";
export const TEST_SESSION_URL = "test://session";

const NEVER_CONNECTED: NetworkTransportConnection = {send: () => undefined, close: () => undefined};
const ONE_AT_A_TIME = 1;

class Direction {
    private readonly deliveries: (() => void)[] = [];
    private silent = false;
    private flushScheduled = false;

    public constructor(private held: boolean) {
    }

    public push(delivery: () => void): void {
        if (this.silent) return;
        this.deliveries.push(delivery);
        this.scheduleFlush();
    }

    public hold(): void {
        this.held = true;
    }

    public release(): void {
        this.held = false;
        this.scheduleFlush();
    }

    public passOne(): void {
        for (const delivery of this.deliveries.splice(0, ONE_AT_A_TIME)) delivery();
    }

    public goSilent(): void {
        this.silent = true;
        this.deliveries.length = 0;
    }

    private scheduleFlush(): void {
        if (this.held || this.flushScheduled) return;
        this.flushScheduled = true;
        setTimeout(() => {
            this.flushScheduled = false;
            while (!this.held && this.deliveries.length > 0) this.passOne();
        }, 0);
    }
}

class Side implements NetworkTransportConnection {
    public handlers: NetworkTransportHandlers | undefined;
    public other!: Side;
    private open = true;

    public constructor(public readonly outgoing: Direction) {
    }

    public send(message: Uint8Array): void {
        if (!this.open) return;
        const copy = message.slice();
        this.outgoing.push(() => {
            if (this.other.open) this.other.handlers?.received(copy);
        });
    }

    public close(): void {
        if (!this.open) return;
        this.open = false;
        this.outgoing.push(() => this.other.lost(NetworkCloseReason.ClosedByPeer));
    }

    public lost(reason: NetworkCloseReason): void {
        if (!this.open) return;
        this.open = false;
        this.handlers?.closed(reason, LINK_DROPPED);
    }
}

export class CollabTestLink implements NetworkClientTransport {
    public unreachable = false;
    private client: Side | undefined;
    private holdsNews = false;

    public constructor(public room: CollabRoom, private readonly options: CollabJoinOptions) {
    }

    public connect(_: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        if (this.unreachable) {
            setTimeout(() => handlers.closed(NetworkCloseReason.Refused, LINK_UNREACHABLE), 0);
            return NEVER_CONNECTED;
        }
        const client = new Side(new Direction(false)), room = new Side(new Direction(this.holdsNews));
        client.other = room;
        room.other = client;
        client.handlers = handlers;
        this.client = client;
        const accept = this.room.acceptor(this.options);
        client.outgoing.push(() => {
            room.handlers = accept(room);
            room.handlers.opened();
            handlers.opened();
        });
        return client;
    }

    public drop(): void {
        const client = this.client;
        this.client = undefined;
        client?.other.lost(NetworkCloseReason.TransportError);
        setTimeout(() => client?.lost(NetworkCloseReason.TransportError), 0);
    }

    public goSilent(): void {
        this.client?.outgoing.goSilent();
        this.client?.other.outgoing.goSilent();
    }

    public dropWithEditsUnderWay(): () => void {
        const client = this.client;
        this.client = undefined;
        setTimeout(() => client?.lost(NetworkCloseReason.TransportError), 0);
        return () => client?.outgoing.release();
    }

    public holdWhatTheClientSends(): void {
        this.client?.outgoing.hold();
    }

    public holdWhatTheRoomSends(): void {
        this.holdsNews = true;
        this.client?.other.outgoing.hold();
    }

    public passOneOfWhatTheRoomSent(): void {
        this.client?.other.outgoing.passOne();
    }

    public releaseWhatTheRoomSent(): void {
        this.holdsNews = false;
        this.client?.other.outgoing.release();
    }
}
