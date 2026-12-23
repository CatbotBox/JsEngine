import {describe, expect, test} from "../../testing/harness";
import {sendMessage} from "../../testing/handDrivenServer";
import {connectionIdsIn, NetworkSessions} from "../../testing/networkSessions";
import type {ClientSession, ServerSession} from "../../testing/networkSessions";
import {NetworkClientState} from "../networkClient";
import {NetworkCloseReason} from "../networkCloseReason";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "../networkLink";
import type {NetworkLink, NetworkLinkSettings} from "../networkLink";
import {NetworkMessageKind} from "../networkMessages";
import type {NetworkServerConnection} from "../networkServer";
import {MALFORMED_ROOM_MESSAGE, NetworkRoom, ROOM_FULL} from "./networkRoom";
import type {NetworkRoomSettings} from "./networkRoom";
import {NetworkRoomArrival, NetworkRoomClient} from "./networkRoomClient";
import {hostRoomInGame, joinRoomInGame} from "./networkRoomInGame";
import {encodedRoomMessage} from "./networkRoomMessages";

type Role = "host" | "player";

const VERSION = 1;
const HOST_CONNECTION_ID = 1;
const SETTLE_MS = 200;
const PAST_TIMEOUT_MS = 800;
const REJOIN_TIME_MS = 60_000;
const QUICK_TIMEOUT: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: 50, timeoutMs: 500};
const TWO_MEMBERS = 2;

function isText(value: unknown): value is string {
    return typeof value === "string";
}

function isRole(value: unknown): value is Role {
    return value === "host" || value === "player";
}

const ROOM: NetworkRoomSettings<string, Role> = {
    version: VERSION, roles: {host: {defaultName: "Host"}, player: {defaultName: "Player"}}, noPresence: "", isPresence: isText, maxMembers: TWO_MEMBERS, rejoinTimeMs: REJOIN_TIME_MS,
};

function roleOf(connection: NetworkServerConnection): {role: Role} {
    return {role: connection.id === HOST_CONNECTION_ID ? "host" : "player"};
}

class Game {
    public readonly sessions = new NetworkSessions();
    public readonly server: ServerSession = this.sessions.serverWorld(QUICK_TIMEOUT);
    public readonly said: string[] = [];
    public readonly room = new NetworkRoom<string, Role, string>(ROOM, {isBody: isText, received: (member, body) => {
        if (body === "break") throw new Error("the game broke");
        this.said.push(`${member.role} ${member.name}: ${body}`);
        this.room.broadcast(body);
    }}, this.sessions.network.now);

    public constructor() {
        hostRoomInGame(this.server.server, this.room, roleOf);
    }

    public names(): string[] {
        return this.room.members.map(member => member.name);
    }

    public join(name: string): Player {
        const player = new Player(this, name);
        this.sessions.run(SETTLE_MS);
        return player;
    }
}

class Player {
    public readonly heard: string[] = [];
    public readonly refusals: string[] = [];
    public readonly arrivals: NetworkRoomArrival[] = [];
    public readonly session: ClientSession;
    public link!: NetworkLink;
    public readonly member: NetworkRoomClient<string, Role, string>;

    public constructor(private readonly game: Game, name: string) {
        this.member = new NetworkRoomClient<string, Role, string>({version: VERSION, name, isPresence: isText, isRole, isBody: isText}, {
            joined: (_, arrival) => this.arrivals.push(arrival),
            received: body => this.heard.push(body),
            refused: reason => this.refusals.push(reason),
        });
        this.session = game.sessions.clientWorld(QUICK_TIMEOUT);
        const {client} = this.session;
        joinRoomInGame(client, this.member);
        const handlers = client.gameMessages!;
        client.gameMessages = {...handlers, joined: link => {
            this.link = link;
            handlers.joined(link);
        }};
        this.connect();
    }

    public connect(): void {
        this.session.client.connect(this.game.server.url);
    }
}

describe("a room over a game's own connections", () => {
    test("whoever joins the game is a member with the role its server gives it; names, presence, chat and the game's messages reach everyone in order", () => {
        const game = new Game();
        const ana = game.join("Ana"), ben = game.join("Ana");
        ana.member.setPresence("ready");
        ana.member.say("hello");
        for (const body of ["one", "two", "three"]) ben.member.send(body);
        game.sessions.run(SETTLE_MS);
        expect(game.room.members.map(({name, role, presence}) => [name, role, presence])).toEqual([["Ana", "host", "ready"], ["Ana (2)", "player", ""]]);
        expect([ana.heard, ben.heard, game.said[0]]).toEqual([["one", "two", "three"], ["one", "two", "three"], "player Ana (2): one"]);
        expect([ben.member.chat.map(message => message.text), ben.member.unreadChat, ben.member.members.length]).toEqual([["hello"], 1, 2]);
        expect([ana.session.client.state, connectionIdsIn(game.server.world)]).toEqual([NetworkClientState.Connected, [1, 2]]);
    });

    test("a player that disconnects leaves the room, and is a member again when it comes back", () => {
        const game = new Game();
        const ana = game.join("Ana"), ben = game.join("Ben");
        ben.session.client.disconnect();
        game.sessions.run(SETTLE_MS);
        expect([game.names(), ben.member.joined, ben.member.members, ana.member.members.map(member => member.name)]).toEqual([["Ana"], false, [], ["Ana"]]);
        ben.connect();
        game.sessions.run(SETTLE_MS);
        expect([game.names(), ben.member.joined, ben.refusals]).toEqual([["Ana", "Ben"], true, []]);
    });

    test("players the game lost find the room as it was; it forgets everything once the last one left on its own", () => {
        const game = new Game();
        const ana = game.join("Ana");
        ana.member.say("hello");
        game.sessions.run(SETTLE_MS);
        game.sessions.network.disconnectSilently();
        game.sessions.run(PAST_TIMEOUT_MS);
        expect([game.names(), ana.member.joined, game.room.chatHistory.length]).toEqual([[], false, 1]);
        ana.connect();
        game.sessions.run(SETTLE_MS);
        ana.session.client.disconnect();
        game.sessions.run(SETTLE_MS);
        expect([ana.arrivals, game.room.chatHistory.length]).toEqual([[NetworkRoomArrival.ToNewRoom, NetworkRoomArrival.ToSameRoom], 0]);
    });

    const refused: readonly {readonly what: string, readonly payload: Uint8Array, readonly reason: string}[] = [
        {what: "bytes that are no room message", payload: new Uint8Array([0xff, 0x00]), reason: MALFORMED_ROOM_MESSAGE},
        {what: "a presence the game doesn't accept", payload: encodedRoomMessage({type: "presence", presence: 5}), reason: MALFORMED_ROOM_MESSAGE},
        {what: "a message the game doesn't accept", payload: encodedRoomMessage({type: "application", body: {}}), reason: MALFORMED_ROOM_MESSAGE},
        {what: "a message the game fails on", payload: encodedRoomMessage({type: "application", body: "break"}), reason: "the room could not handle a message: the game broke"},
    ];
    for (const {what, payload, reason} of refused) {
        test(`${what} ends that player's connection with the reason; the server's step doesn't throw and the others play on`, () => {
            const game = new Game();
            const ana = game.join("Ana"), ben = game.join("Ben");
            sendMessage(ben.link, {kind: NetworkMessageKind.GameMessage, payload});
            game.sessions.run(SETTLE_MS);
            expect([ben.refusals, ben.session.client.state, ben.member.joined]).toEqual([[reason], NetworkClientState.Disconnected, false]);
            ana.member.send("still here");
            game.sessions.run(SETTLE_MS);
            expect([game.names(), ana.heard, game.server.server.connectionCount]).toEqual([["Ana"], ["still here"], 1]);
        });
    }

    test("a player beyond the room's limit is told so and leaves the game too", () => {
        const game = new Game();
        game.join("Ana");
        game.join("Ben");
        const third = game.join("Cleo");
        expect([third.refusals, third.session.client.state, game.names(), game.server.server.connectionCount]).toEqual([[ROOM_FULL], NetworkClientState.Disconnected, ["Ana", "Ben"], 2]);
    });

    test("a message above the cap ends the connection of whoever wrote it, not the game", () => {
        const game = new Game();
        const ana = game.join("Ana"), ben = game.join("Ben");
        ben.member.send("x".repeat(QUICK_TIMEOUT.maxMessageBytes));
        game.sessions.run(SETTLE_MS);
        expect([ben.session.client.closeReason, game.names(), ana.member.joined, game.said]).toEqual([NetworkCloseReason.MessageTooLarge, ["Ana"], true, []]);
    });

    test("closing the room tells every player and ends their connections", () => {
        const game = new Game();
        const ana = game.join("Ana"), ben = game.join("Ben");
        game.room.close("the round is over");
        game.sessions.run(SETTLE_MS);
        expect([ana.refusals, ben.refusals, game.server.server.connectionCount]).toEqual([["the round is over"], ["the round is over"], 0]);
    });

    test("one server or client carries one room, given before anyone joins", () => {
        const game = new Game();
        expect(() => hostRoomInGame(game.server.server, game.room, roleOf)).toThrow("it carries one room");
        const ana = game.join("Ana");
        expect(() => joinRoomInGame(ana.session.client, ana.member)).toThrow("it joins one room");
        const roomless = game.sessions.serverWorld(), late = game.sessions.clientWorld();
        late.client.connect(roomless.url);
        game.sessions.run(SETTLE_MS);
        expect(() => joinRoomInGame(late.client, ana.member)).toThrow("already joined a server");
        expect(() => hostRoomInGame(roomless.server, game.room, roleOf)).toThrow("before clients join");
    });
});
