import {describe, expect, test} from "../../testing/harness";
import {
    DEFAULT_MAX_CHAT_LENGTH,
    DEFAULT_MAX_NAME_LENGTH,
    DEFAULT_MAX_PRESENCE_BYTES,
    DEFAULT_ROOM_COLORS,
    GREETING_TOO_LARGE,
    JOIN_FIRST,
    MALFORMED_ROOM_MESSAGE,
    NetworkRoom,
    REPLACED_BY_REJOINING,
    ROOM_CLOSED,
    ROOM_FULL,
} from "./networkRoom";
import type {NetworkRoomApplication, NetworkRoomMembership, NetworkRoomSettings} from "./networkRoom";
import {DEFAULT_CHAT_HISTORY_LENGTH, NETWORK_ROOM_VERSION} from "./networkRoomMessages";
import type {NetworkRoomChatMessage, NetworkRoomMember} from "./networkRoomMessages";

const Role = {Player: "player", Watcher: "watcher"} as const;

type Role = typeof Role[keyof typeof Role];

interface Move {
    readonly step: number;
    readonly deep?: unknown;
}

const VERSION = 3;
const SENT_AT_MS = 1_700_000_000_000;
const KEY_LENGTH = 32;
const REJOIN_TIME_MS = 60_000;
const NESTED_TOO_DEEP = 50_000;
const PLAYER = {role: Role.Player};
const WATCHER = {role: Role.Watcher};

function isWhereabouts(value: unknown): value is string {
    if (value === "throws") throw new Error("a check that fails");
    return typeof value === "string";
}

function isMove(value: unknown): value is Move {
    return typeof (value as Move | null)?.step === "number";
}

const SETTINGS: NetworkRoomSettings<string, Role> = {
    version: VERSION,
    roles: {player: {defaultName: "Player"}, watcher: {defaultName: "Watcher"}},
    noPresence: "nowhere",
    isPresence: isWhereabouts,
};

class CountingGame implements NetworkRoomApplication<string, Role, Move> {
    public readonly isBody = isMove;
    public readonly moves: [string, Role, number][] = [];
    public emptiedCount = 0;
    public greeting: unknown = {level: 4};

    public received({name, role}: NetworkRoomMember<string, Role>, {step}: Move): void {
        if (step < 0) throw new Error("nobody walks backwards");
        this.moves.push([name, role, step]);
    }

    public greetingFor(): unknown {
        return this.greeting;
    }

    public emptied(): void {
        this.emptiedCount++;
    }
}

interface Heard {
    readonly type: string;
    readonly [field: string]: unknown;
}

let nextKey = 0;

class Peer {
    public readonly received: Heard[] = [];
    public closed = false;
    public readonly key: string;
    private readonly membership: NetworkRoomMembership;

    public constructor(room: NetworkRoom<string, Role, Move>, options: {readonly role: Role; readonly defaultName?: string; readonly groups?: readonly string[]} = PLAYER, key: string = `${nextKey++}`.padStart(KEY_LENGTH, "k")) {
        this.key = key;
        this.membership = room.join({
            send: payload => void this.received.push(JSON.parse(new TextDecoder().decode(payload)) as Heard),
            close: () => this.closed = true,
        }, options);
    }

    public sendText(text: string): void {
        this.membership.receive(new TextEncoder().encode(text));
    }

    public send(message: object): void {
        this.sendText(JSON.stringify(message));
    }

    public join(name: string | null = null, changes: object = {}): this {
        this.send({type: "join", roomVersion: NETWORK_ROOM_VERSION, version: VERSION, name, key: this.key, ...changes});
        return this;
    }

    public leave(): void {
        this.membership.leave();
    }

    public lose(): void {
        this.membership.lost();
    }

    public last(type: string): Heard | undefined {
        return [...this.received].reverse().find(message => message.type === type);
    }

    public members(): readonly NetworkRoomMember<string, Role>[] {
        return (this.last("members")?.members ?? []) as readonly NetworkRoomMember<string, Role>[];
    }

    public names(): string[] {
        return this.members().map(member => member.name);
    }

    public chat(): NetworkRoomChatMessage[] {
        return this.received.filter(message => message.type === "chat").map(message => message.message as NetworkRoomChatMessage);
    }

    public refusal(): readonly [boolean, unknown] {
        return [this.closed, this.last("refused")?.reason];
    }
}

function gameRoom(changes: Partial<NetworkRoomSettings<string, Role>> = {}, nowMs: () => number = () => SENT_AT_MS): {readonly game: CountingGame; readonly room: NetworkRoom<string, Role, Move>} {
    const game = new CountingGame();
    return {game, room: new NetworkRoom({...SETTINGS, ...changes}, game, nowMs)};
}

describe("the network room", () => {
    test("members join with unique names and free colours, are greeted, and leave again", () => {
        const {room} = gameRoom();
        const ana = new Peer(room, {role: Role.Player, defaultName: "ana"}).join(), twin = new Peer(room).join("ana"), unnamed = new Peer(room, WATCHER).join("  ");
        expect([ana.last("welcome")?.memberId, ana.last("welcome")?.greeting]).toEqual([1, {level: 4}]);
        expect(unnamed.names()).toEqual(["ana", "ana (2)", "Watcher 3"]);
        expect(unnamed.members().map(member => member.color)).toEqual(DEFAULT_ROOM_COLORS.slice(0, 3));
        twin.leave();
        expect(ana.names()).toEqual(["ana", "Watcher 3"]);
        expect(new Peer(room).join("Ben").members()[2].color).toBe(DEFAULT_ROOM_COLORS[1]);
    });

    test("a member renames itself; the name stays unique, printable and short, and an empty one falls back to its default", () => {
        const {room} = gameRoom();
        const ana = new Peer(room, {role: Role.Player, defaultName: "ana"}).join(), ben = new Peer(room).join("Ben");
        const renamed = (name: string): string[] => {
            ana.send({type: "rename", name});
            return ben.names();
        };
        expect(renamed("Ben")).toEqual(["Ben (2)", "Ben"]);
        expect(renamed(" ")).toEqual(["ana", "Ben"]);
        expect(renamed("\u001b[31mred\ud800")).toEqual(["[31mred", "Ben"]);
        expect(renamed("x".repeat(DEFAULT_MAX_NAME_LENGTH * 2))[0].length).toBe(DEFAULT_MAX_NAME_LENGTH);
    });

    test("presence reaches everyone with the member list", () => {
        const {room} = gameRoom();
        const ana = new Peer(room).join("Ana"), ben = new Peer(room).join("Ben");
        ana.send({type: "presence", presence: "the cave"});
        expect(ben.members().map(member => member.presence)).toEqual(["the cave", "nowhere"]);
    });

    test("chat goes to everyone, the sender too; text is trimmed, printable and cut to the limit, and empty text is dropped", () => {
        const {room} = gameRoom();
        const ana = new Peer(room).join("Ana"), gus = new Peer(room, WATCHER).join("Gus");
        ana.send({type: "chat", text: "  hello\u0007there  "});
        gus.send({type: "chat", text: "   "});
        gus.send({type: "chat", text: "y".repeat(DEFAULT_MAX_CHAT_LENGTH * 2)});
        expect(ana.chat()).toEqual(gus.chat());
        expect(ana.chat()).toEqual([
            {id: 1, memberId: 1, name: "Ana", color: DEFAULT_ROOM_COLORS[0], text: "hello there", timeMs: SENT_AT_MS},
            {id: 2, memberId: 2, name: "Gus", color: DEFAULT_ROOM_COLORS[1], text: "y".repeat(DEFAULT_MAX_CHAT_LENGTH), timeMs: SENT_AT_MS},
        ]);
    });

    test("a joiner is welcomed with the latest chat, and once everyone left it is gone and the application hears of it", () => {
        const {room, game} = gameRoom();
        const ana = new Peer(room).join("Ana");
        for (let index = 0; index < DEFAULT_CHAT_HISTORY_LENGTH + 2; index++) ana.send({type: "chat", text: `message ${index}`});
        const ben = new Peer(room).join("Ben");
        const welcomed = ben.last("welcome")?.chat as NetworkRoomChatMessage[];
        expect([welcomed.length, welcomed[0].text]).toEqual([DEFAULT_CHAT_HISTORY_LENGTH, "message 2"]);
        ana.leave();
        expect(game.emptiedCount).toBe(0);
        ben.leave();
        expect([game.emptiedCount, new Peer(room).join().last("welcome")?.chat]).toEqual([1, []]);
    });

    test("the application's messages arrive with who sent them, and go to one member or to all in order", () => {
        const {room, game} = gameRoom();
        const ana = new Peer(room).join("Ana"), ben = new Peer(room, WATCHER).join("Ben"), joining = new Peer(room);
        ben.send({type: "application", body: {step: 5}});
        expect(game.moves).toEqual([["Ben", Role.Watcher, 5]]);
        expect([room.broadcast({step: 1}), room.send(2, {step: 2}), room.send(3, {step: 3}), room.send(9, {step: 4}), room.broadcast({step: 6})]).toEqual([true, true, false, false, true]);
        const steps = (peer: Peer): unknown[] => peer.received.filter(message => message.type === "application").map(message => (message.body as Move).step);
        expect([steps(ana), steps(ben), steps(joining)]).toEqual([[1, 6], [1, 2, 6], []]);
    });

    test("a role comes from the host only, whatever a member claims", () => {
        const {room, game} = gameRoom();
        const watcher = new Peer(room, WATCHER).join("Wes", {role: Role.Player, options: {role: Role.Player}});
        watcher.send({type: "rename", name: "Wes", role: Role.Player});
        watcher.send({type: "application", role: Role.Player, body: {step: 1, role: Role.Player}});
        expect([watcher.members()[0].role, game.moves]).toEqual([Role.Watcher, [["Wes", Role.Watcher, 1]]]);
    });

    test("what a member may not send ends its own connection with the reason, and nothing is thrown or sent on", () => {
        const deep = `${"[".repeat(NESTED_TOO_DEEP)}${"]".repeat(NESTED_TOO_DEEP)}`;
        const refusals: readonly (readonly [string, string])[] = [
            ["not json", MALFORMED_ROOM_MESSAGE],
            ["null", MALFORMED_ROOM_MESSAGE],
            [`{"type":"dance"}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"presence","presence":5}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"presence","presence":"throws"}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"presence","presence":"${"x".repeat(DEFAULT_MAX_PRESENCE_BYTES)}"}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"rename","name":5}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"chat"}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"application","body":{}}`, MALFORMED_ROOM_MESSAGE],
            [`{"type":"application","body":{"step":-1}}`, "the room could not handle a message: nobody walks backwards"],
        ];
        for (const [text, reason] of refusals) {
            const {room, game} = gameRoom();
            const ana = new Peer(room).join("Ana"), mallory = new Peer(room).join("Mallory");
            mallory.sendText(text);
            expect(mallory.refusal()).toEqual([true, reason]);
            mallory.send({type: "chat", text: "still here?"});
            expect([ana.closed, ana.names(), ana.chat(), game.moves]).toEqual([false, ["Ana"], [], []]);
        }
        const {room} = gameRoom();
        const ana = new Peer(room).join("Ana");
        new Peer(room).join("Mallory").sendText(`{"type":"application","body":{"step":1,"deep":${deep}}}`);
        expect([ana.closed, room.broadcast({step: 1})]).toEqual([false, true]);
    });

    test("a message that fits in no frame, or can't be written, is sent to nobody", () => {
        const {room, game} = gameRoom();
        const ana = new Peer(room).join("Ana");
        const endless: {toJSON(): unknown} = {toJSON: () => [endless.toJSON()]};
        expect(() => JSON.stringify(endless)).toThrow(RangeError);
        expect([room.broadcast({step: 1, deep: "x".repeat(300_000)}), room.send(1, {step: 1, deep: endless}), ana.closed]).toEqual([false, false, false]);
        game.greeting = "x".repeat(300_000);
        expect(new Peer(room).join("Ben").refusal()).toEqual([true, GREETING_TOO_LARGE]);
        expect(ana.names()).toEqual(["Ana"]);
        expect(() => gameRoom({maxPresenceBytes: 100_000})).toThrow("above the 262142-byte message cap");
    });

    test("a member joins before anything else, with the room's version, a key and while there is room", () => {
        const {room} = gameRoom({maxMembers: 1});
        const early = new Peer(room), old = new Peer(room), keyless = new Peer(room);
        early.send({type: "chat", text: "hi"});
        expect(early.refusal()).toEqual([true, JOIN_FIRST]);
        old.join(null, {version: VERSION + 1});
        expect(old.refusal()).toEqual([true, "the room speaks version 1.3 of its messages and this member version 1.4; both sides need the same version"]);
        keyless.join(null, {key: "short"});
        expect(keyless.refusal()).toEqual([true, MALFORMED_ROOM_MESSAGE]);
        const ana = new Peer(room).join("Ana").join("Ana again");
        expect([ana.names(), new Peer(room).join("Ben").refusal(), room.memberCount]).toEqual([["Ana"], [true, ROOM_FULL], 1]);
    });

    test("a member that joins again takes its old place, so its old connection says nothing more", () => {
        const {room, game} = gameRoom({maxMembers: 2});
        const ana = new Peer(room).join("Ana"), ben = new Peer(room).join("Ben");
        const again = new Peer(room, PLAYER, ana.key).join("Ana");
        expect(ana.refusal()).toEqual([true, REPLACED_BY_REJOINING]);
        ana.send({type: "application", body: {step: 1}});
        again.send({type: "application", body: {step: 2}});
        expect([ben.names(), game.moves]).toEqual([["Ben", "Ana"], [["Ana", Role.Player, 2]]]);
        expect(ben.members()[1].color).toBe(DEFAULT_ROOM_COLORS[0]);
    });

    test("somebody alone who joins again before the room missed them finds everything as it was", () => {
        const {room, game} = gameRoom();
        const ana = new Peer(room).join("Ana");
        ana.send({type: "chat", text: "hello"});
        const again = new Peer(room, PLAYER, ana.key).join("Ana");
        ana.lose();
        expect([game.emptiedCount, (again.last("welcome")?.chat as NetworkRoomChatMessage[]).length, again.names()]).toEqual([0, 1, ["Ana"]]);
    });

    test("a room keeps what it holds for a while when it lost its last members, and not when they left", () => {
        let nowMs = SENT_AT_MS;
        const {room, game} = gameRoom({rejoinTimeMs: REJOIN_TIME_MS}, () => nowMs);
        const chatAfter = (absentMs: number, end: (peer: Peer) => void): number => {
            const ana = new Peer(room).join("Ana"), ben = new Peer(room).join("Ben");
            ana.send({type: "chat", text: "hello"});
            ana.lose();
            end(ben);
            nowMs += absentMs;
            const again = new Peer(room).join("Ana");
            const kept = (again.last("welcome")?.chat as NetworkRoomChatMessage[]).length;
            nowMs += REJOIN_TIME_MS;
            again.leave();
            return kept;
        };
        expect([chatAfter(REJOIN_TIME_MS - 1, ben => ben.lose()), game.emptiedCount]).toEqual([1, 1]);
        expect([chatAfter(REJOIN_TIME_MS - 1, ben => ben.leave()), game.emptiedCount]).toEqual([1, 2]);
        expect([chatAfter(REJOIN_TIME_MS, ben => ben.lose()), game.emptiedCount]).toEqual([0, 4]);
        const ana = new Peer(room).join("Ana");
        ana.leave();
        expect(game.emptiedCount).toBe(5);
    });

    test("a member whose connection fails while it is sent to leaves, and the others stay", () => {
        const {room} = gameRoom();
        const ana = new Peer(room).join("Ana");
        const broken = room.join({send: payload => {
            if (new TextDecoder().decode(payload).includes("application")) throw new Error("gone");
        }, close: () => undefined}, PLAYER);
        broken.receive(new TextEncoder().encode(JSON.stringify({type: "join", roomVersion: NETWORK_ROOM_VERSION, version: VERSION, name: "Bo", key: "b".repeat(KEY_LENGTH)})));
        expect(ana.names()).toEqual(["Ana", "Bo"]);
        room.broadcast({step: 1});
        expect([ana.names(), room.memberCount]).toEqual([["Ana"], 1]);
    });

    test("a group that joined through the same door is refused with one reason, and the others stay", () => {
        const {room} = gameRoom();
        const host = new Peer(room).join("Host"), ana = new Peer(room, {...PLAYER, groups: ["street", "corner"]}).join("Ana"), ben = new Peer(room, {...WATCHER, groups: ["street"]}).join("Ben");
        const undecided = new Peer(room, {...PLAYER, groups: ["street"]});
        expect(["street", "corner", "roof"].map(group => room.membersOf(group).map(({name}) => name))).toEqual([["Ana", "Ben"], ["Ana"], []]);
        room.refuseGroup("street", "the street is closed");
        expect([ana, ben, undecided].map(peer => peer.refusal())).toEqual([ana, ben, undecided].map(() => [true, "the street is closed"]));
        expect([host.refusal(), host.names(), room.membersOf("street")]).toEqual([[false, undefined], ["Host"], []]);
    });

    test("a closed room refuses its members and whoever comes later", () => {
        const {room} = gameRoom();
        const ana = new Peer(room).join("Ana");
        room.close();
        expect([ana.refusal(), new Peer(room).refusal(), room.memberCount]).toEqual([[true, ROOM_CLOSED], [true, ROOM_CLOSED], 0]);
    });
});
