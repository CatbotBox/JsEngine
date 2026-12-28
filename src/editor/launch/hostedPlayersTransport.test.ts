import {errorText} from "../../engine/debugging/errorText";
import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import type {NetworkTransportConnection} from "../../engine/network/networkTransport";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import {hostedGameMessage} from "../model/hostedGameMessages";
import type {HostedGameMessage, ServedWorldMessage} from "../model/hostedGameMessages";
import {playerFrame, PlayerFrameKind, playerFrameOf, readAmountOf} from "../project/playerFrames";
import type {PlayerFrame} from "../project/playerFrames";
import {StreamedFrameReader} from "../project/streamedFrames";
import {BYTES_PER_READ_REPORT, HostedPlayersTransport, MESSAGES_PER_READ_REPORT} from "./hostedPlayersTransport";

const PORT = 7790;
const PLAYER = 1;
const OTHER_PLAYER = 2;
const MAX_FRAME_BYTES = 1024 * 1024;
const MAX_MESSAGE_BYTES = 2048;

function payload(kind: PlayerFrameKind, player: number, bytes?: Uint8Array): Uint8Array {
    return new StreamedFrameReader(MAX_FRAME_BYTES).push(playerFrame(kind, player, bytes))[0];
}

class Rig {
    public readonly posted: HostedGameMessage[] = [];
    public readonly heard: string[] = [];
    public readonly connections: NetworkTransportConnection[] = [];
    public readonly transport: HostedPlayersTransport;
    private listener: (event: {readonly data: unknown}) => void = () => undefined;

    public constructor() {
        this.transport = new HostedPlayersTransport({
            postMessage: message => this.posted.push(message as HostedGameMessage),
            addEventListener: (_type, listener) => this.listener = listener,
        });
    }

    public listen(): {close(): void; readonly port: number} {
        return this.transport.listen(PORT, connection => {
            const player = this.connections.push(connection);
            return {
                opened: () => this.heard.push(`${player} joined`),
                received: message => this.heard.push(`${player} sent ${message.join()}`),
                closed: reason => this.heard.push(`${player} left: ${reason}`),
            };
        });
    }

    public tell(message: ServedWorldMessage): void {
        this.listener({data: hostedGameMessage(message)});
    }

    public players(...frames: Uint8Array[]): void {
        this.tell({kind: "fromPlayers", frames});
    }

    public async sent(): Promise<PlayerFrame[]> {
        await nextTask();
        const reader = new StreamedFrameReader(MAX_FRAME_BYTES);
        return this.posted.splice(0).flatMap(message => message.kind === "toPlayers" ? message.frames : []).flatMap(frame => reader.push(frame)).map(frame => playerFrameOf(frame)!);
    }
}

describe("the transport of a server world inside the editor", () => {
    test("knows the port it serves, and asks for it with the game's message cap", async () => {
        const rig = new Rig();
        expect(rig.transport.servedPortOrNone).toBe(undefined);
        rig.tell({kind: "serve", port: PORT});
        expect(rig.transport.servedPortOrNone).toBe(PORT);
        const opening = rig.transport.openPort(MAX_MESSAGE_BYTES);
        expect(rig.posted).toEqual([hostedGameMessage({kind: "openPort", maxMessageBytes: MAX_MESSAGE_BYTES})]);
        rig.tell({kind: "portOpened", port: PORT});
        await opening;
        const refused = rig.transport.openPort(MAX_MESSAGE_BYTES);
        rig.tell({kind: "portRefused", reason: "in use"});
        expect(await refused.then(() => "", errorText)).toBe("in use");
    });

    test("gives each player a connection of its own", async () => {
        const rig = new Rig();
        rig.listen();
        rig.players(payload(PlayerFrameKind.Joined, PLAYER), payload(PlayerFrameKind.Joined, OTHER_PLAYER), payload(PlayerFrameKind.Message, OTHER_PLAYER, new Uint8Array([4, 5])), payload(PlayerFrameKind.Left, PLAYER));
        expect(rig.heard).toEqual(["1 joined", "2 joined", "2 sent 4,5", `1 left: ${NetworkCloseReason.ClosedByPeer}`]);
        rig.connections[0].send(new Uint8Array([1]));
        rig.connections[1].send(new Uint8Array([6]));
        rig.connections[1].close();
        rig.connections[1].send(new Uint8Array([7]));
        expect((await rig.sent()).map(({kind, player, bytes}) => [kind, player, ...bytes])).toEqual([[PlayerFrameKind.Message, OTHER_PLAYER, 6], [PlayerFrameKind.Left, OTHER_PLAYER]]);
    });

    test("reports what it read of a player by count and by size", async () => {
        const rig = new Rig();
        rig.listen();
        rig.players(payload(PlayerFrameKind.Joined, PLAYER), ...Array.from({length: MESSAGES_PER_READ_REPORT + 1}, () => payload(PlayerFrameKind.Message, PLAYER, new Uint8Array(2))));
        rig.players(payload(PlayerFrameKind.Message, PLAYER, new Uint8Array(BYTES_PER_READ_REPORT)));
        expect((await rig.sent()).map(readAmountOf)).toEqual([{messages: MESSAGES_PER_READ_REPORT, bytes: MESSAGES_PER_READ_REPORT * 2}, {messages: 2, bytes: BYTES_PER_READ_REPORT + 2}]);
    });

    test("lets every player go when the server closes, and takes no more", async () => {
        const rig = new Rig(), listener = rig.listen();
        rig.players(payload(PlayerFrameKind.Joined, PLAYER));
        listener.close();
        rig.players(payload(PlayerFrameKind.Joined, OTHER_PLAYER), payload(PlayerFrameKind.Message, PLAYER, new Uint8Array([1])));
        expect(rig.heard).toEqual(["1 joined"]);
        expect((await rig.sent()).map(({kind, player}) => [kind, player])).toEqual([[PlayerFrameKind.Left, PLAYER]]);
    });
});
