import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import type {NetworkConditions} from "../../engine/network/networkConditions";
import type {EditorNetworkStats, EditorRequest, EditorResultOf} from "../editorProtocol";
import type {EditorNoticeLevel} from "./editorSession";
import type {NetworkPlaySettings} from "../project/editorSettings";
import {NetworkPlaySessions} from "./networkPlaySessions";
import type {NetworkPlayClient, NetworkPlayClientStart, NetworkPlayServer, NetworkPlaySlot} from "./networkPlaySessions";

type FakePort = object;

const TWO_CLIENTS: NetworkPlaySettings = {clientCount: 2, oneWayLatencyMs: 40, jitterMs: 5, lossFraction: 0.01, retransmitDelayMs: 120};
const SERVER_STATS: EditorNetworkStats = {
    roundTripMs: 12, bytesSentPerSecond: 2048, bytesReceivedPerSecond: 512, lastSnapshotBytes: 300, ghostCount: 9, deferredGhostCount: 0,
    connectionCount: 2, inputMarginTicks: 2, lateInputCount: 0, earlyInputCount: 0, mispredictionCount: 0, resimulatedTickCount: 0, predictedSpawnMissCount: 0,
};
const FIRST_CLIENT = 1;

function answer<R extends EditorRequest>(request: R): EditorResultOf<R> {
    switch (request.op) {
        case "startNetworkServer":
            return {listening: true} as EditorResultOf<R>;
        case "getNetworkStats":
            return {stats: SERVER_STATS} as EditorResultOf<R>;
        default:
            return {mode: "play", gameplayTicks: 0, worldStoppedError: null} as EditorResultOf<R>;
    }
}

class FakeServer implements NetworkPlayServer<FakePort> {
    public readonly requests: string[] = [];
    public readonly accepted: FakePort[] = [];

    public async request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request.op);
        return answer(request);
    }

    public acceptNetworkPort(port: FakePort): void {
        this.accepted.push(port);
    }
}

class FakeClient implements NetworkPlayClient {
    public readonly requests: string[] = [];
    public disposed = false;

    public constructor(public readonly start: NetworkPlayClientStart<FakePort, NetworkPlaySlot>) {
    }

    public async request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request.op === "setMode" ? `setMode ${request.mode}` : request.op);
        return answer(request);
    }

    public setNetworkConditions(): void {
    }

    public dispose(): void {
        this.disposed = true;
    }
}

interface Rig {
    readonly sessions: NetworkPlaySessions<FakePort, NetworkPlaySlot>;
    readonly server: FakeServer;
    readonly clients: FakeClient[];
    readonly notices: {level: EditorNoticeLevel, text: string}[];
    readonly log: string[];
    readonly release: () => void;
    current: FakeServer | undefined;
}

function rig(settings: NetworkPlaySettings, options: {readonly heldStarts?: boolean} = {}): Rig {
    const server = new FakeServer();
    const clients: FakeClient[] = [];
    const notices: {level: EditorNoticeLevel, text: string}[] = [];
    const log: string[] = [];
    let releaseHeld: () => void = () => undefined;
    const held = new Promise<void>(resolve => releaseHeld = resolve);
    const built: Rig = {
        server, clients, notices, log, current: server, release: () => releaseHeld(),
        sessions: new NetworkPlaySessions<FakePort, NetworkPlaySlot>({
            settings: async () => settings,
            server: () => built.current,
            channel: () => ({port1: {}, port2: {}}),
            views: {
                open: count => {
                    log.push(`open ${count} views`);
                    return Array.from({length: count}, (_, index): NetworkPlaySlot => ({client: index + FIRST_CLIENT}));
                },
                focus: () => undefined,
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

    test("a client still starting when play stops is disposed as soon as it is ready", async () => {
        const built = rig(TWO_CLIENTS, {heldStarts: true});
        await built.sessions.modeApplied("play");
        expect(built.sessions.sessions.length).toBe(3);
        built.sessions.stopped();
        built.release();
        await built.sessions.whenClientsStarted();
        await nextTask();
        expect(built.clients.length).toBe(2);
        expect(built.clients.every(client => client.disposed && client.requests.length === 0)).toBe(true);
        expect(built.sessions.sessions).toEqual([]);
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
        const reloaded = new FakeServer();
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
