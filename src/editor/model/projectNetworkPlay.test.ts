import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {FREE_RUNNING} from "../../engine/tasks/runOptions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {InputEvent} from "../../engine/input/inputEvent";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEvent, EditorNetworkStats} from "../editorProtocol";
import type {NetworkPlaySettings} from "../project/editorSettings";
import {CachedNetworkPlaySettings} from "../project/networkPlaySettings";
import type {RelayableFetch} from "../project/fetchRelayServing";
import type {EditorNoticeLevel} from "./editorSession";
import {FakeProjectWorker} from "./fakeProjectWorker";
import {MemoryProjectTree} from "./memoryProjectTree";
import {NOT_NETWORKED_TEXT} from "./networkPlaySessions";
import {NETWORK_SESSION_MESSAGE_TYPE} from "./networkSessionProtocol";
import {ProjectNetworkPlay} from "./projectNetworkPlay";
import {inputEventsMessage} from "./projectWorldInputMessages";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {ProjectWorldWorker} from "./projectWorldWorker";
import type {ProjectWorldWorkerStart} from "./projectWorldWorker";

interface Notice {
    readonly level: EditorNoticeLevel;
    readonly text: string;
}

interface PostedPortMessage {
    readonly type: unknown;
    readonly kind: unknown;
    readonly port: MessagePort;
    readonly conditions?: NetworkConditions;
}

const SERVER_URL = "/__project/p1/worker.js?v=1";
const CLIENT_URL = "/__project/p1/worker.js?v=2";
const ENTITY_COUNT = 3;
const TWO_CLIENTS: NetworkPlaySettings = {clientCount: 2, oneWayLatencyMs: 40, jitterMs: 5, lossFraction: 0, retransmitDelayMs: 120};
const SINGLE_PLAYER: NetworkPlaySettings = {...TWO_CLIENTS, clientCount: 0};
const SLOWER_LATENCY_MS = 90;
const SERVER = 0;
const FIRST_CLIENT = 1;
const SECOND_CLIENT = 2;
const PORT_CHECK_TEXT = "the server end";
const CELL_FRAME = {cells: "a client frame"};
const FOCUS_GAINED: InputEvent = {type: "focus", focused: true};
const CLIENT_STATS: EditorNetworkStats = {
    roundTripMs: 30, bytesSentPerSecond: 100, bytesReceivedPerSecond: 900, lastSnapshotBytes: 120, ghostCount: 4, deferredGhostCount: 0,
    connectionCount: 1, inputMarginTicks: 2, lateInputCount: 0, earlyInputCount: 0, mispredictionCount: 0, resimulatedTickCount: 0, predictedSpawnMissCount: 0,
};
const SERVER_STATS: EditorNetworkStats = {...CLIENT_STATS, connectionCount: 2};
const PLAY_STOPPED: EditorEvent = {kind: "modeChanged", mode: "edit", gameplayTicks: 0};
const UNUSED_FETCH: RelayableFetch = () => Promise.reject(new Error("not fetched in these tests"));
const NO_CANVAS = (): OffscreenCanvas => {
    throw new Error("cells worlds take no canvas");
};

function nextTask(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

function portMessagesOf(worker: FakeProjectWorker, kind: string): PostedPortMessage[] {
    return worker.posted.filter((message): message is PostedPortMessage => {
        const fields = message as {readonly type?: unknown, readonly kind?: unknown};
        return fields.type === NETWORK_SESSION_MESSAGE_TYPE && fields.kind === kind;
    });
}

function inputMessagesOf(worker: FakeProjectWorker): unknown[] {
    const inputType = inputEventsMessage([]).type;
    return worker.posted.filter(message => (message as {readonly type?: unknown}).type === inputType);
}

class NetworkPlayRig {
    public readonly server = new FakeProjectWorker(SERVER_URL, ENTITY_COUNT);
    public readonly clients: FakeProjectWorker[] = [];
    public readonly notices: Notice[] = [];
    public readonly ports: MessagePort[] = [];
    public readonly play: ProjectNetworkPlay;
    private serverWorld: ProjectWorldWorker | undefined;

    public constructor(settings: NetworkPlaySettings | undefined) {
        this.play = new ProjectNetworkPlay({
            backend: "cells",
            server: () => this.serverWorld,
            startClient: (network, frames, events) => this.spawn(CLIENT_URL, frames, {network, onFrame: events.frame, onFailed: events.failed}),
            notice: (level, text) => this.notices.push({level, text}),
            channel: () => {
                const channel = new MessageChannel();
                this.ports.push(channel.port1, channel.port2);
                return channel;
            },
        });
        if (settings !== undefined) this.play.useSettings(new CachedNetworkPlaySettings({read: async () => settings, write: async saved => saved}));
    }

    public async startServer(): Promise<void> {
        this.serverWorld = await this.spawn(SERVER_URL, new ProjectWorldFrames("cells"), {onFrame: (_world, frame) => frame.release(), onFailed: () => undefined}, this.server);
    }

    public async playing(): Promise<void> {
        await this.startServer();
        await this.play.sessions.modeApplied("play");
        await this.play.sessions.whenClientsStarted();
    }

    public dispose(): void {
        this.play.dispose();
        this.serverWorld?.dispose();
        for (const port of this.ports) port.close();
    }

    private spawn(url: string, frames: ProjectWorldFrames, handlers: Pick<ProjectWorldWorkerStart, "onFrame" | "onFailed" | "network">, existingOrNone?: FakeProjectWorker): Promise<ProjectWorldWorker> {
        return ProjectWorldWorker.start({
            workerUrl: url,
            runMode: FREE_RUNNING,
            files: new MemoryProjectTree(),
            fetch: UNUSED_FETCH,
            frames,
            createCanvas: NO_CANVAS,
            spawnWorker: spawnedUrl => {
                const worker = existingOrNone ?? new FakeProjectWorker(spawnedUrl, ENTITY_COUNT);
                if (existingOrNone === undefined) this.clients.push(worker);
                setTimeout(() => worker.ready(), 0);
                return worker;
            },
            ...handlers,
        });
    }
}

const rigs: NetworkPlayRig[] = [];

afterEach(() => {
    for (const rig of rigs.splice(0)) rig.dispose();
});

function rigWith(settings: NetworkPlaySettings | undefined): NetworkPlayRig {
    const rig = new NetworkPlayRig(settings);
    rigs.push(rig);
    return rig;
}

function receivedOn(port: MessagePort): Promise<unknown> {
    return new Promise(resolve => {
        port.addEventListener("message", event => resolve(event.data));
        port.start();
    });
}

describe("ProjectNetworkPlay (multiplayer Play over the project's editor workers)", () => {
    test("Play hands the server world one end of a channel per client; each client world joins on the other end before its init, a view opens per client and Client 1 asks for focus", async () => {
        const rig = rigWith(TWO_CLIENTS);
        await rig.playing();
        expect(rig.server.requestedOps.filter(op => op === "startNetworkServer").length).toBe(1);
        const accepted = portMessagesOf(rig.server, "accept");
        expect(accepted.length).toBe(TWO_CLIENTS.clientCount);
        expect(rig.clients.map(client => client.url)).toEqual([CLIENT_URL, CLIENT_URL]);
        for (const client of rig.clients) {
            const [join] = portMessagesOf(client, "join");
            expect([client.posted[0] === join, join.conditions?.oneWayLatencyMs, (client.posted[1] as {readonly type?: unknown}).type]).toEqual([true, TWO_CLIENTS.oneWayLatencyMs, "init"]);
            expect(client.requestedOps.includes("setMode")).toBe(true);
        }
        const clientEnd = portMessagesOf(rig.clients[0], "join")[0].port;
        const received = receivedOn(clientEnd);
        accepted[0].port.postMessage(PORT_CHECK_TEXT);
        expect(await received).toBe(PORT_CHECK_TEXT);
        expect(rig.play.views.views.map(view => [view.client, view.panel, view.title])).toEqual([[FIRST_CLIENT, "client:1", "Game (Client 1)"], [SECOND_CLIENT, "client:2", "Game (Client 2)"]]);
        expect(rig.play.views.focusRequest).toBe(FIRST_CLIENT);
        expect(rig.play.sessions.sessions.map(session => [session.label, session.role])).toEqual([["Server", "server"], ["Client 1", "client"], ["Client 2", "client"]]);
    });

    test("a client world's frames reach its own view, input sent to the view reaches that world, and its stats and the server's reach their session lines", async () => {
        const rig = rigWith(TWO_CLIENTS);
        await rig.playing();
        const [first, second] = rig.play.views.views;
        rig.clients[0].networkStats = CLIENT_STATS;
        rig.server.networkStats = SERVER_STATS;
        rig.clients[1].send({type: "frame", frame: CELL_FRAME});
        expect([first.frames.frameNumber, second.frames.frameNumber, second.frames.frame]).toEqual([0, 1, CELL_FRAME]);
        first.sendInput([FOCUS_GAINED]);
        expect([inputMessagesOf(rig.clients[0]), inputMessagesOf(rig.clients[1])]).toEqual([[inputEventsMessage([FOCUS_GAINED])], []]);
        expect([await rig.play.sessions.sessions[SERVER].networkStats(), await rig.play.sessions.sessions[FIRST_CLIENT].networkStats()]).toEqual([SERVER_STATS, CLIENT_STATS]);
    });

    test("Stop ends every client world and closes the views; the server world leaving play on its own does the same", async () => {
        const rig = rigWith(TWO_CLIENTS);
        await rig.playing();
        const [view] = rig.play.views.views;
        rig.clients[0].send({type: "frame", frame: CELL_FRAME});
        rig.play.sessions.stopped();
        expect([rig.clients.every(client => client.terminated), rig.play.views.views.length, view.frames.frame, rig.play.sessions.sessions.length]).toEqual([true, 0, undefined, 0]);
        await rig.play.sessions.modeApplied("play");
        await rig.play.sessions.whenClientsStarted();
        expect(rig.play.views.views.length).toBe(TWO_CLIENTS.clientCount);
        rig.play.serverEvent(PLAY_STOPPED);
        expect([rig.clients.every(client => client.terminated), rig.play.views.views.length]).toEqual([true, 0]);
    });

    test("a client world that fails leaves the session with its error, one that quits leaves without one, and the other keeps playing", async () => {
        const rig = rigWith(TWO_CLIENTS);
        await rig.playing();
        rig.clients[0].fail("boom");
        expect(rig.notices.slice(-2)).toEqual([{level: "error", text: "Client 1 stopped: boom"}, {level: "info", text: "Client 1 left the multiplayer Play"}]);
        rig.clients[1].send({type: "quit"});
        expect(rig.notices.slice(-1)).toEqual([{level: "info", text: "Client 2 left the multiplayer Play"}]);
        expect(rig.clients.map(client => client.terminated)).toEqual([true, true]);
        expect(rig.play.views.views.length).toBe(TWO_CLIENTS.clientCount);
    });

    test("saved settings reach the running clients as new conditions", async () => {
        const rig = rigWith(TWO_CLIENTS);
        await rig.playing();
        await rig.play.settings?.save({...TWO_CLIENTS, oneWayLatencyMs: SLOWER_LATENCY_MS});
        for (const client of rig.clients) {
            const conditions = client.posted.at(-1) as {readonly kind?: unknown, readonly conditions?: NetworkConditions};
            expect([conditions.kind, conditions.conditions?.oneWayLatencyMs]).toEqual(["conditions", SLOWER_LATENCY_MS]);
        }
    });

    test("with no clients set, or no settings kept yet, Play stays single-player: no server, no views, no client worlds", async () => {
        for (const settings of [SINGLE_PLAYER, undefined]) {
            const rig = rigWith(settings);
            await rig.playing();
            expect([rig.server.requestedOps.includes("startNetworkServer"), rig.play.views.views.length, rig.clients.length]).toEqual([false, 0, 0]);
        }
    });

    test("a project without networking plays single-player and says why", async () => {
        const rig = rigWith(TWO_CLIENTS);
        rig.server.hostsNetworkSessions = false;
        await rig.playing();
        expect([rig.play.views.views.length, rig.clients.length, rig.notices]).toEqual([0, 0, [{level: "warn", text: NOT_NETWORKED_TEXT}]]);
    });

    test("console errors and a stop of a client world are named after its client; info lines stay out of the notices", async () => {
        const rig = rigWith(TWO_CLIENTS);
        await rig.playing();
        const client = rig.clients[1];
        client.send({type: EDITOR_MESSAGE_TYPE, event: {kind: "console", level: "info", text: "joined", timeMs: 1}});
        client.send({type: EDITOR_MESSAGE_TYPE, event: {kind: "console", level: "error", text: "bad ghost", timeMs: 2}});
        client.send({type: EDITOR_MESSAGE_TYPE, event: {kind: "worldStopped", error: "crashed"}});
        await nextTask();
        expect(rig.notices).toEqual([{level: "error", text: "Client 2: bad ghost"}, {level: "error", text: "Client 2 stopped: crashed"}]);
        client.send({type: EDITOR_MESSAGE_TYPE, event: PLAY_STOPPED});
        expect([client.terminated, rig.notices.at(-1)?.text]).toEqual([true, "Client 2 left the multiplayer Play"]);
    });
});
