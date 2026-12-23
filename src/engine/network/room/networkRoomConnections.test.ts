import {describe, expect, test} from "../../testing/harness";
import {MemoryNetwork, memoryNetworkUrl} from "../../testing/memoryNetwork";
import {NetworkCloseReason} from "../networkCloseReason";
import type {NetworkLinkSettings} from "../networkLink";
import type {NetworkMessageLink, Repeat} from "./networkMessageLink";
import {NetworkRoom} from "./networkRoom";
import type {NetworkRoomSettings} from "./networkRoom";
import {MALFORMED_ROOM_ANSWER, NetworkRoomArrival, NetworkRoomClient} from "./networkRoomClient";
import {connectToRoom, roomAcceptor} from "./networkRoomConnections";

type Role = "player";

const VERSION = 1;
const PORT = 1;
const SEED = 3;
const STEP_MS = 100;
const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const REJOIN_TIME_MS = MINUTE_MS;
const HIDDEN_FOR_MS = 10 * MINUTE_MS;
const SETTINGS: NetworkLinkSettings = {maxMessageBytes: 262_144, pingIntervalMs: 5 * SECOND_MS, timeoutMs: 30 * SECOND_MS};

function isText(value: unknown): value is string {
    return typeof value === "string";
}

const ROOM: NetworkRoomSettings<string, Role> = {version: VERSION, roles: {player: {defaultName: "Player"}}, noPresence: "", isPresence: isText, rejoinTimeMs: REJOIN_TIME_MS};

interface Repeated {
    readonly action: () => void;
    readonly intervalMs: number;
    dueMs: number;
}

class Scene {
    public readonly network = new MemoryNetwork({seed: SEED});
    public readonly said: string[] = [];
    public readonly room = new NetworkRoom<string, Role, string>(ROOM, {isBody: isText, received: (member, body) => {
        this.said.push(`${member.name}: ${body}`);
        this.room.broadcast(body);
    }}, this.network.now);
    private readonly repeated = new Set<Repeated>();

    public constructor() {
        this.network.serverTransport.listen(PORT, roomAcceptor(this.room, {role: "player"}, {settings: SETTINGS, nowMs: this.network.now, repeat: this.repeatEvery()}));
    }

    public get timerCount(): number {
        return this.repeated.size;
    }

    public repeatEvery(slowestMs: number = 0): Repeat {
        return (action, askedMs) => {
            const intervalMs = Math.max(askedMs, slowestMs);
            const each: Repeated = {action, intervalMs, dueMs: this.network.now() + intervalMs};
            this.repeated.add(each);
            return () => void this.repeated.delete(each);
        };
    }

    public advance(ms: number): void {
        for (let passed = 0; passed < ms; passed += STEP_MS) {
            this.network.advance(STEP_MS);
            for (const each of [...this.repeated]) {
                if (each.dueMs > this.network.now() || !this.repeated.has(each)) continue;
                each.dueMs += each.intervalMs;
                each.action();
            }
        }
    }

    public names(): string[] {
        return this.room.members.map(member => member.name);
    }
}

class Player {
    public readonly heard: string[] = [];
    public readonly events: string[] = [];
    public readonly arrivals: NetworkRoomArrival[] = [];
    public readonly closes: NetworkCloseReason[] = [];
    public readonly client: NetworkRoomClient<string, Role, string>;
    public link: NetworkMessageLink;

    public constructor(scene: Scene, name: string, private readonly slowestUpdateMs: number = 0) {
        this.client = new NetworkRoomClient<string, Role, string>({version: VERSION, name, isPresence: isText, isRole: (value): value is Role => value === "player", isBody: isText}, {
            joined: (_, arrival) => {
                this.events.push("joined");
                this.arrivals.push(arrival);
            },
            membersChanged: () => this.events.push(`members ${this.client.members.map(member => member.name).join()}`),
            chatChanged: () => this.events.push(`chat ${this.client.unreadChat}`),
            received: body => this.heard.push(body),
            refused: reason => this.events.push(`refused ${reason}`),
        });
        this.link = this.connect(scene);
    }

    public connect(scene: Scene): NetworkMessageLink {
        const {network} = scene;
        this.link = connectToRoom(this.client, network.clientTransport, memoryNetworkUrl(PORT), reason => this.closes.push(reason), {settings: SETTINGS, nowMs: network.now, repeat: scene.repeatEvery(this.slowestUpdateMs)});
        return this.link;
    }
}

describe("a room over the network", () => {
    test("members talk through their links: names, presence, chat with an unread count, and the application's messages", () => {
        const scene = new Scene();
        const ana = new Player(scene, "Ana"), ben = new Player(scene, "Ben");
        ana.client.setPresence("the cave");
        expect([ana.client.joined, ana.client.say("too early")]).toEqual([false, false]);
        scene.advance(SECOND_MS);
        expect([ana.client.joined, ana.client.selfIdOrNone, scene.names(), ben.client.members.map(member => member.presence)]).toEqual([true, 1, ["Ana", "Ben"], ["the cave", ""]]);
        expect([ana.client.say("hello"), ana.client.say("  ")]).toEqual([true, false]);
        ana.client.send("north");
        ana.client.rename("Anna");
        scene.advance(SECOND_MS);
        expect([scene.said, ana.heard, ben.heard, scene.names()]).toEqual([["Ana: north"], ["north"], ["north"], ["Anna", "Ben"]]);
        expect([ana.client.unreadChat, ben.client.unreadChat, ben.client.chat.map(message => message.text)]).toEqual([0, 1, ["hello"]]);
        ben.client.markChatRead();
        expect([ben.client.unreadChat, ben.events.filter(event => event.startsWith("chat"))]).toEqual([0, ["chat 0", "chat 1", "chat 0"]]);
        ben.link.close();
        scene.advance(SECOND_MS);
        expect([scene.names(), ben.closes]).toEqual([["Anna"], []]);
    });

    test("a member whose timers run once a minute, as in a hidden browser tab, stays and hears everything", () => {
        const scene = new Scene();
        const hidden = new Player(scene, "Hidden", MINUTE_MS), ana = new Player(scene, "Ana");
        scene.advance(SECOND_MS);
        for (let passed = 0; passed < HIDDEN_FOR_MS; passed += MINUTE_MS) {
            ana.client.send(`minute ${passed / MINUTE_MS}`);
            scene.advance(MINUTE_MS);
        }
        expect([hidden.closes, scene.names(), hidden.heard.length]).toEqual([[], ["Hidden", "Ana"], HIDDEN_FOR_MS / MINUTE_MS]);
    });

    test("a member that falls silent is dropped after the timeout; it notices too, and joins again under its own name and presence", () => {
        const scene = new Scene();
        const ana = new Player(scene, "Ana");
        ana.client.setPresence("the cave");
        scene.advance(SECOND_MS);
        scene.network.disconnectSilently();
        scene.advance(SETTINGS.timeoutMs - 2 * SETTINGS.pingIntervalMs);
        expect(scene.names()).toEqual(["Ana"]);
        scene.advance(3 * SETTINGS.pingIntervalMs);
        expect([scene.names(), ana.closes, ana.client.joined, ana.client.members, scene.timerCount]).toEqual([[], [NetworkCloseReason.TimedOut], false, [], 0]);
        ana.connect(scene);
        scene.advance(SECOND_MS);
        expect([ana.client.joined, scene.room.members.map(member => [member.name, member.presence])]).toEqual([true, [["Ana", "the cave"]]]);
        expect([ana.client.isOwn(1), ana.client.isOwn(2), ana.client.isOwn(3)]).toEqual([true, true, false]);
    });

    test("a member that joins again before the room missed it keeps its name, and its old connection ends", () => {
        const scene = new Scene();
        const ana = new Player(scene, "Ana");
        scene.advance(SECOND_MS);
        ana.connect(scene);
        scene.advance(SECOND_MS);
        expect([scene.names(), ana.client.selfIdOrNone, ana.closes]).toEqual([["Ana"], 2, []]);
    });

    test("a member that comes to another room doesn't take the ids it had in the first for its own", () => {
        const first = new Scene(), second = new Scene();
        const ana = new Player(first, "Ana");
        first.advance(SECOND_MS);
        expect(ana.client.isOwn(1)).toBe(true);
        const ben = new Player(second, "Ben");
        second.advance(SECOND_MS);
        ana.connect(second);
        second.advance(SECOND_MS);
        ben.client.say("hello");
        second.advance(SECOND_MS);
        expect([ana.client.isOwn(1), ana.client.isOwn(2), ana.client.unreadChat]).toEqual([false, true, 1]);
    });

    test("a room keeps its chat for members it lost, and forgets it once the last one closed its connection", () => {
        const scene = new Scene();
        const ana = new Player(scene, "Ana");
        scene.advance(SECOND_MS);
        ana.client.say("hello");
        scene.advance(SECOND_MS);
        scene.network.disconnectSilently();
        scene.advance(SETTINGS.timeoutMs + 2 * SETTINGS.pingIntervalMs);
        expect([scene.names(), scene.room.chatHistory.length]).toEqual([[], 1]);
        ana.connect(scene);
        scene.advance(SECOND_MS);
        expect(ana.client.chat.map(message => message.text)).toEqual(["hello"]);
        ana.link.close();
        scene.advance(SECOND_MS);
        expect(scene.room.chatHistory.length).toBe(0);
        ana.connect(scene);
        scene.advance(SECOND_MS);
        expect(ana.arrivals).toEqual([NetworkRoomArrival.ToNewRoom, NetworkRoomArrival.ToSameRoom, NetworkRoomArrival.ToNewRoom]);
    });

    test("a message above the cap closes the connection on the side that wrote it", () => {
        const scene = new Scene();
        const ana = new Player(scene, "Ana");
        scene.advance(SECOND_MS);
        ana.client.send("x".repeat(SETTINGS.maxMessageBytes));
        scene.advance(SECOND_MS);
        expect([ana.closes, scene.names(), scene.said]).toEqual([[NetworkCloseReason.MessageTooLarge], [], []]);
    });

    test("a refusal is told once with its reason and ends the connection; so does an answer the member can't read", () => {
        const scene = new Scene();
        const ana = new Player(scene, "Ana");
        scene.advance(SECOND_MS);
        scene.room.close("the host went home");
        scene.advance(SECOND_MS);
        expect([ana.events.slice(-2), ana.closes, scene.timerCount]).toEqual([["refused the host went home", "members "], [], 0]);
        ana.client.connected({send: () => undefined, close: () => ana.events.push("closed")}).receive(new TextEncoder().encode("{}"));
        expect(ana.events.slice(-2)).toEqual([`refused ${MALFORMED_ROOM_ANSWER}`, "closed"]);
    });
});
