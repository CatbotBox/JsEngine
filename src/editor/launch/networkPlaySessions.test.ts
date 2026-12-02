import {describe, expect, test} from "../../engine/testing/harness";
import {PERFECT_NETWORK_CONDITIONS} from "../../engine/network/networkConditions";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {EditorNetworkStats, EditorRequest, EditorResultOf} from "../editorProtocol";
import type {EditorNoticeLevel} from "../model/editorSession";
import type {ClientViewSlot} from "../page/editorShellContract";
import {DEFAULT_NETWORK_PLAY_SETTINGS} from "../project/editorSettings";
import type {NetworkPlaySettings} from "../project/editorSettings";
import {NetworkPlaySessions, NOT_NETWORKED_TEXT} from "./networkPlaySessions";
import type {NetworkPlayClient, NetworkPlayClientStart, NetworkPlayServer} from "./networkPlaySessions";

interface FakePort {
    readonly name: string;
}

const TWO_CLIENTS: NetworkPlaySettings = {clientCount: 2, oneWayLatencyMs: 40, jitterMs: 5, lossFraction: 0.01, retransmitDelayMs: 120};
const SLOWER: NetworkConditions = {oneWayLatencyMs: 90, jitterMs: 15, lossFraction: 0.05, retransmitDelayMs: 300};
const SERVER_STATS: EditorNetworkStats = {
    roundTripMs: 12, bytesSentPerSecond: 2048, bytesReceivedPerSecond: 512, lastSnapshotBytes: 300, ghostCount: 9, deferredGhostCount: 0,
    connectionCount: 2, inputMarginTicks: 2, lateInputCount: 0, earlyInputCount: 0, mispredictionCount: 0, resimulatedTickCount: 0, predictedSpawnMissCount: 0,
};
const FIRST_CLIENT = 1;
const SECOND_CLIENT = 2;
const DETACHED_VIEWPORT = {} as HTMLElement;

function answer<R extends EditorRequest>(request: R, listening: boolean): EditorResultOf<R> {
    switch (request.op) {
        case "startNetworkServer":
            return {listening} as EditorResultOf<R>;
        case "getNetworkStats":
            return {stats: SERVER_STATS} as EditorResultOf<R>;
        default:
            return {mode: "play", gameplayTicks: 0, worldStoppedError: null} as EditorResultOf<R>;
    }
}

class FakeServer implements NetworkPlayServer<FakePort> {
    public readonly requests: string[] = [];
    public readonly accepted: FakePort[] = [];

    public constructor(private readonly listening: boolean) {
    }

    public async request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request.op);
        return answer(request, this.listening);
    }

    public acceptNetworkPort(port: FakePort): void {
        this.accepted.push(port);
    }
}

class FakeClient implements NetworkPlayClient {
    public readonly requests: string[] = [];
    public readonly conditions: NetworkConditions[] = [];
    public disposed = false;

    public constructor(public readonly start: NetworkPlayClientStart<FakePort>) {
    }

    public async request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request.op === "setMode" ? `setMode ${request.mode}` : request.op);
        return answer(request, true);
    }

    public setNetworkConditions(conditions: NetworkConditions): void {
        this.conditions.push(conditions);
    }

    public dispose(): void {
        this.disposed = true;
    }
}

interface Rig {
    readonly sessions: NetworkPlaySessions<FakePort>;
    readonly server: FakeServer;
    readonly clients: FakeClient[];
    readonly opened: number[];
    readonly focused: number[];
    readonly notices: {level: EditorNoticeLevel, text: string}[];
    readonly log: string[];
    readonly release: () => void;
    current: FakeServer | undefined;
}

function rig(settings: NetworkPlaySettings, options: {readonly listening?: boolean, readonly heldStarts?: boolean} = {}): Rig {
    const server = new FakeServer(options.listening ?? true);
    const clients: FakeClient[] = [];
    const opened: number[] = [];
    const focused: number[] = [];
    const notices: {level: EditorNoticeLevel, text: string}[] = [];
    const log: string[] = [];
    let channels = 0;
    let releaseHeld: () => void = () => undefined;
    const held = new Promise<void>(resolve => releaseHeld = resolve);
    const built: Rig = {
        server, clients, opened, focused, notices, log, current: server, release: () => releaseHeld(),
        sessions: new NetworkPlaySessions<FakePort>({
            settings: async () => settings,
            server: () => built.current,
            channel: () => {
                channels++;
                return {port1: {name: `server end ${channels}`}, port2: {name: `client end ${channels}`}};
            },
            views: {
                open: count => {
                    opened.push(count);
                    log.push(`open ${count} views`);
                    return Array.from({length: count}, (_, index): ClientViewSlot => ({client: index + FIRST_CLIENT, viewport: DETACHED_VIEWPORT}));
                },
                focus: client => focused.push(client),
                close: () => log.push("close views"),
            },
            startClient: async start => {
                if (options.heldStarts === true) await held;
                const client = new FakeClient(start);
                clients.push(client);
                return client;
            },
            notice: (level, text) => notices.push({level, text}),
        }),
    };
    return built;
}

describe("multiplayer Play sessions", () => {
    test("with no clients set, Play stays single-player: no server, no views, no client", async () => {
        const {sessions, server, clients, opened} = rig(DEFAULT_NETWORK_PLAY_SETTINGS);
        await sessions.modeApplied("play");
        await sessions.stepped();
        await sessions.whenClientsStarted();
        expect(server.requests).toEqual([]);
        expect(opened).toEqual([]);
        expect(clients.length).toBe(0);
        expect(sessions.sessions).toEqual([]);
        await sessions.leavingPlay();
        expect(server.requests).toEqual([]);
    });

    test("the server listens first, then each client starts on the other end of its own channel in the edit world's mode", async () => {
        const {sessions, server, clients, opened, focused} = rig(TWO_CLIENTS);
        await sessions.modeApplied("play");
        await sessions.whenClientsStarted();
        expect(server.requests).toEqual(["startNetworkServer"]);
        expect(opened).toEqual([TWO_CLIENTS.clientCount]);
        expect(server.accepted.map(port => port.name)).toEqual(["server end 1", "server end 2"]);
        expect(clients.map(client => [client.start.slot.client, client.start.label, client.start.port.name])).toEqual([
            [FIRST_CLIENT, "Client 1", "client end 1"],
            [SECOND_CLIENT, "Client 2", "client end 2"],
        ]);
        expect(clients.every(client => client.start.conditions.oneWayLatencyMs === TWO_CLIENTS.oneWayLatencyMs)).toBe(true);
        expect(clients.map(client => client.requests)).toEqual([["setMode play"], ["setMode play"]]);
        expect(focused).toEqual([FIRST_CLIENT]);
        expect(sessions.sessions.map(session => [session.label, session.role])).toEqual([["Server", "server"], ["Client 1", "client"], ["Client 2", "client"]]);
        expect(await sessions.sessions[0].networkStats()).toEqual(SERVER_STATS);
        expect(await sessions.sessions[1].networkStats()).toEqual(SERVER_STATS);
    });

    test("pause and step reach every client, and Stop disposes the clients and closes their views before the edit world stops", async () => {
        const {sessions, clients, log} = rig(TWO_CLIENTS);
        const changes: number[] = [];
        sessions.onChange(() => changes.push(sessions.sessions.length));
        await sessions.modeApplied("play");
        await sessions.whenClientsStarted();
        await sessions.modeApplied("paused");
        await sessions.stepped();
        await sessions.modeApplied("play");
        expect(clients.map(client => client.requests)).toEqual([
            ["setMode play", "setMode paused", "step", "setMode play"],
            ["setMode play", "setMode paused", "step", "setMode play"],
        ]);
        await sessions.leavingPlay();
        expect(clients.every(client => client.disposed)).toBe(true);
        expect(log).toEqual(["open 2 views", "close views"]);
        expect(sessions.sessions).toEqual([]);
        expect(changes.at(-1)).toBe(0);
        await sessions.modeApplied("edit");
        expect(log).toEqual(["open 2 views", "close views"]);
    });

    test("a step from edit mode starts the clients paused", async () => {
        const {sessions, clients} = rig(TWO_CLIENTS);
        await sessions.stepped();
        await sessions.whenClientsStarted();
        expect(clients.map(client => client.requests)).toEqual([["setMode paused"], ["setMode paused"]]);
    });

    test("a project without networking plays single-player and says why", async () => {
        const {sessions, server, opened, notices} = rig(TWO_CLIENTS, {listening: false});
        await sessions.modeApplied("play");
        await sessions.whenClientsStarted();
        expect(server.requests).toEqual(["startNetworkServer"]);
        expect(opened).toEqual([]);
        expect(notices).toEqual([{level: "warn", text: NOT_NETWORKED_TEXT}]);
        expect(sessions.isRunning).toBe(false);
    });

    test("a client still starting when play stops is disposed as soon as it is ready", async () => {
        const built = rig(TWO_CLIENTS, {heldStarts: true});
        await built.sessions.modeApplied("play");
        expect(built.sessions.sessions.length).toBe(3);
        built.sessions.stopped();
        built.release();
        await built.sessions.whenClientsStarted();
        await new Promise(done => setTimeout(done, 0));
        expect(built.clients.length).toBe(2);
        expect(built.clients.every(client => client.disposed && client.requests.length === 0)).toBe(true);
        expect(built.sessions.sessions).toEqual([]);
    });

    test("saved conditions reach the running clients", async () => {
        const {sessions, clients} = rig(TWO_CLIENTS);
        await sessions.modeApplied("play");
        await sessions.whenClientsStarted();
        sessions.setConditions(SLOWER);
        expect(clients.map(client => client.conditions.at(-1))).toEqual([SLOWER, SLOWER]);
        sessions.setConditions(PERFECT_NETWORK_CONDITIONS);
        expect(clients.map(client => client.conditions.at(-1))).toEqual([PERFECT_NETWORK_CONDITIONS, PERFECT_NETWORK_CONDITIONS]);
    });

    test("a client that quits leaves the session while the others keep playing", async () => {
        const {sessions, clients, notices} = rig(TWO_CLIENTS);
        await sessions.modeApplied("play");
        await sessions.whenClientsStarted();
        clients[0].start.ended();
        expect(clients.map(client => client.disposed)).toEqual([true, false]);
        expect(notices.at(-1)?.text).toBe("Client 1 left the multiplayer Play");
        expect(await sessions.sessions[1].networkStats()).toBe(null);
        await sessions.modeApplied("paused");
        expect(clients[0].requests).toEqual(["setMode play"]);
        expect(clients[1].requests).toEqual(["setMode play", "setMode paused"]);
    });

    test("suspend and resume restart the clients against the current server, as a hot reload does", async () => {
        const built = rig(TWO_CLIENTS);
        await built.sessions.modeApplied("play");
        await built.sessions.whenClientsStarted();
        built.sessions.suspend();
        expect(built.clients.every(client => client.disposed)).toBe(true);
        const reloaded = new FakeServer(true);
        built.current = reloaded;
        await built.sessions.resume();
        await built.sessions.whenClientsStarted();
        expect(reloaded.requests).toEqual(["startNetworkServer"]);
        expect(reloaded.accepted.length).toBe(TWO_CLIENTS.clientCount);
        expect(built.clients.slice(TWO_CLIENTS.clientCount).map(client => client.requests)).toEqual([["setMode play"], ["setMode play"]]);
        built.sessions.stopped();
        await built.sessions.resume();
        expect(reloaded.requests).toEqual(["startNetworkServer"]);
    });
});
