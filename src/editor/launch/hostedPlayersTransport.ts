import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkListener, NetworkServerTransport, NetworkTransportAcceptor, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network/networkTransport";
import {playerFrame, PlayerFrameKind, playerFrameOf, readFrame} from "../project/playerFrames";
import type {PlayerFrame} from "../project/playerFrames";
import {hostedGameMessage, hostedGameMessageOf} from "../model/hostedGameMessages";

export interface HostedPlayersScope {
    postMessage(message: unknown, transfer: ArrayBuffer[]): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export const MESSAGES_PER_READ_REPORT = 64;
export const BYTES_PER_READ_REPORT = 64 * 1024;

const PLAYER_LEFT_DETAIL = "the player left";
const NOTHING_READ = 0;

class HostedPlayerConnection implements NetworkTransportConnection {
    public handlers: NetworkTransportHandlers | undefined;
    private readMessages = NOTHING_READ;
    private readBytes = NOTHING_READ;
    private closed = false;

    public constructor(private readonly player: number, private readonly post: (frame: Uint8Array) => void) {
    }

    public send(message: Uint8Array): void {
        if (!this.closed) this.post(playerFrame(PlayerFrameKind.Message, this.player, message));
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.post(playerFrame(PlayerFrameKind.Left, this.player));
    }

    public receive(message: Uint8Array): void {
        if (this.closed) return;
        this.readMessages++;
        this.readBytes += message.length;
        if (this.readMessages >= MESSAGES_PER_READ_REPORT || this.readBytes >= BYTES_PER_READ_REPORT) this.reportRead();
        this.handlers?.received(message);
    }

    public left(): void {
        if (this.closed) return;
        this.closed = true;
        this.handlers?.closed(NetworkCloseReason.ClosedByPeer, PLAYER_LEFT_DETAIL);
    }

    private reportRead(): void {
        this.post(readFrame(this.player, {messages: this.readMessages, bytes: this.readBytes}));
        this.readMessages = NOTHING_READ;
        this.readBytes = NOTHING_READ;
    }
}

export class HostedPlayersTransport implements NetworkServerTransport {
    private readonly connections = new Map<number, HostedPlayerConnection>();
    private readonly waiting: Uint8Array[] = [];
    private accept: NetworkTransportAcceptor | undefined;
    private portOrNone: number | undefined;
    private settleOpening: {readonly opened: () => void; readonly refused: (error: Error) => void} | undefined;

    public constructor(private readonly scope: HostedPlayersScope) {
        scope.addEventListener("message", ({data}) => this.receive(data));
    }

    public get servedPortOrNone(): number | undefined {
        return this.portOrNone;
    }

    public openPort(maxMessageBytes: number): Promise<void> {
        return new Promise((opened, refused) => {
            this.settleOpening = {opened, refused};
            this.scope.postMessage(hostedGameMessage({kind: "openPort", maxMessageBytes}), []);
        });
    }

    public listen(port: number, accept: NetworkTransportAcceptor): NetworkListener {
        this.accept = accept;
        return {
            port: this.portOrNone ?? port,
            close: () => {
                this.accept = undefined;
                for (const connection of [...this.connections.values()]) connection.close();
                this.connections.clear();
            },
        };
    }

    private receive(data: unknown): void {
        const message = hostedGameMessageOf(data);
        switch (message?.kind) {
            case "serve":
                this.portOrNone = message.port;
                return;
            case "portOpened":
                this.portOrNone = message.port;
                this.settleOpening?.opened();
                return;
            case "portRefused":
                this.settleOpening?.refused(new Error(message.reason));
                return;
            case "fromPlayers":
                for (const payload of message.frames) {
                    const frame = playerFrameOf(payload);
                    if (frame !== undefined) this.receiveFrame(frame);
                }
                return;
        }
    }

    private receiveFrame({kind, player, bytes}: PlayerFrame): void {
        const connection = this.connections.get(player);
        if (kind === PlayerFrameKind.Joined) this.join(player);
        else if (kind === PlayerFrameKind.Message) connection?.receive(bytes);
        else if (kind === PlayerFrameKind.Left) {
            this.connections.delete(player);
            connection?.left();
        }
    }

    private join(player: number): void {
        const accept = this.accept;
        if (accept === undefined) return;
        const connection = new HostedPlayerConnection(player, frame => this.post(frame));
        this.connections.set(player, connection);
        connection.handlers = accept(connection);
        connection.handlers.opened();
    }

    private post(frame: Uint8Array): void {
        this.waiting.push(frame);
        if (this.waiting.length === 1) queueMicrotask(() => this.postWaiting());
    }

    private postWaiting(): void {
        const frames = this.waiting.splice(0);
        this.scope.postMessage(hostedGameMessage({kind: "toPlayers", frames}), frames.map(({buffer}) => buffer as ArrayBuffer));
    }
}
