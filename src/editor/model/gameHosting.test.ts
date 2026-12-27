import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import type {EditorEvent, EditorEventMessage, EditorRequest} from "../editorProtocol";
import type {HostedGameRequest} from "../project/hostedGameApi";
import type {HostedGameLinkListener} from "../project/hostedGameLink";
import type {EditorNoticeLevel} from "./editorSession";
import {ALREADY_HOSTING, GameHosting, HOSTED_SERVER_LABEL, HOSTING_OUTSIDE_PLAY, HOSTING_REFUSED, portClosedText, portOpenedText} from "./gameHosting";
import type {OpenedPort, ServerWorld} from "./gameHosting";
import {hostedGameMessage} from "./hostedGameMessages";
import type {HostedGameMessage, HostingRequest} from "./hostedGameMessages";
import type {ProjectWorker} from "./projectWorker";
import type {ServedPlayers} from "./servedPlayers";

const PORT = 7790;
const MAX_MESSAGE_BYTES = 1024;
const ADDRESS = {port: PORT, lanAddresses: ["192.168.1.20", "100.64.0.5"]};
const FIRST_LAUNCH = 1;
const SECOND_LAUNCH = 2;
const FRAME = new Uint8Array([1, 2, 3]);
const START: HostingRequest = {kind: "start", launch: FIRST_LAUNCH, port: PORT};
const STARTED = hostedGameMessage({kind: "started", launch: FIRST_LAUNCH, address: ADDRESS});
const OPENED: readonly [EditorNoticeLevel, string] = ["info", portOpenedText(ADDRESS)];
const CLOSED: readonly [EditorNoticeLevel, string] = ["info", portClosedText(PORT)];
const PLAY: EditorRequest = {op: "setMode", mode: "play"};
const STOP: EditorRequest = {op: "setMode", mode: "edit"};
const PLAY_STOPPED: EditorEventMessage = {type: EDITOR_MESSAGE_TYPE, event: {kind: "modeChanged", mode: "edit", gameplayTicks: 0}};

class GameWorker {
    public readonly answers: HostedGameMessage[] = [];
    private readonly listeners: ((event: {readonly data: unknown}) => void)[] = [];

    public postMessage(message: unknown): void {
        this.answers.push(message as HostedGameMessage);
    }

    public addEventListener(type: string, listener: (event: {readonly data: unknown}) => void): void {
        if (type === "message") this.listeners.push(listener);
    }

    public says(data: unknown): void {
        for (const listener of this.listeners) listener({data});
    }
}

class Port implements OpenedPort {
    public readonly address = ADDRESS;
    public readonly sent: Uint8Array[] = [];
    public listener: HostedGameLinkListener | undefined;
    public closed = false;

    public follow(listener: HostedGameLinkListener): void {
        this.listener = listener;
    }

    public send(frames: readonly Uint8Array[]): void {
        this.sent.push(...frames);
    }

    public close(): void {
        this.closed = true;
    }
}

class Server implements ServerWorld {
    public readonly fromPlayers: Uint8Array[] = [];
    public disposed = false;
    private listener: ((event: EditorEvent) => void) | undefined;
    public readonly events = {
        onEvent: (listener: (event: EditorEvent) => void) => {
            this.listener = listener;
            return () => undefined;
        },
    };

    public constructor(public readonly players: ServedPlayers, public readonly failed: (text: string) => void) {
    }

    public passFromPlayers(frames: Uint8Array[]): void {
        this.fromPlayers.push(...frames);
    }

    public dispose(): void {
        this.disposed = true;
    }

    public logs(level: "error" | "log", text: string): void {
        this.listener!({kind: "console", level, text} as EditorEvent);
    }
}

type OpenPort = (request: HostedGameRequest) => Promise<OpenedPort>;

class Rig {
    public readonly worker = new GameWorker();
    public readonly ports: Port[] = [];
    public readonly servers: Server[] = [];
    public readonly notices: (readonly [EditorNoticeLevel, string])[] = [];
    public readonly hosting: GameHosting;

    public constructor(openPortOrNone: OpenPort | undefined = undefined, opensPort = true) {
        const open: OpenPort = openPortOrNone ?? (async () => {
            const port = new Port();
            this.ports.push(port);
            return port;
        });
        this.hosting = new GameHosting(this.worker as unknown as ProjectWorker, {
            openPortOrNone: opensPort ? open : undefined,
            startServer: async (players, failed) => {
                const server = new Server(players, failed);
                this.servers.push(server);
                await players.openPort(MAX_MESSAGE_BYTES);
                return server;
            },
            notice: (level, text) => this.notices.push([level, text]),
        });
        this.hosting.follow(PLAY);
    }

    public async asks(request: HostingRequest): Promise<void> {
        this.worker.says(hostedGameMessage(request));
        await nextTask();
    }
}

async function hosting(): Promise<Rig> {
    const rig = new Rig();
    await rig.asks(START);
    expect(rig.worker.answers).toEqual([STARTED]);
    return rig;
}

describe("a game that hosts from Play", () => {
    test("starts a server world whose players come through the opened port, and the Console names the port", async () => {
        const {ports: [port], servers: [server], notices} = await hosting();
        port.listener!.received([FRAME]);
        server.players.toPlayers([FRAME]);
        expect([server.fromPlayers, port.sent, notices]).toEqual([[FRAME], [FRAME], [OPENED]]);
        expect(OPENED[1]).toBe("Port 7790 is open: players can join the hosted game at 192.168.1.20:7790, 100.64.0.5:7790");
    });

    const endings: readonly (readonly [string, (rig: Rig) => void])[] = [
        ["the game stops hosting", rig => rig.worker.says(hostedGameMessage({kind: "stop", launch: FIRST_LAUNCH}))],
        ["the game's world says that Play stopped", rig => rig.worker.says(PLAY_STOPPED)],
        ["the editor asks to stop, before the game's world answers", rig => rig.hosting.follow(STOP)],
        ["the game's world goes away", rig => rig.hosting.stop()],
    ];
    for (const [when, end] of endings) {
        test(`closes the port and ends the server world once when ${when}, and may host again`, async () => {
            const rig = await hosting();
            end(rig);
            end(rig);
            expect([rig.ports[0].closed, rig.servers[0].disposed, rig.notices]).toEqual([true, true, [OPENED, CLOSED]]);
            rig.hosting.follow(PLAY);
            await rig.asks({...START, launch: SECOND_LAUNCH});
            expect(rig.worker.answers.at(-1)).toEqual({...STARTED, launch: SECOND_LAUNCH});
            expect(rig.ports[1].closed).toBe(false);
        });
    }

    const failures: readonly (readonly [string, (rig: Rig) => void])[] = [
        ["the port is lost", rig => rig.ports[0].listener!.ended("broken")],
        ["the server world fails", rig => rig.servers[0].failed("broken")],
    ];
    for (const [when, fail] of failures) {
        test(`says why it ended when ${when}, and leaves nothing open`, async () => {
            const rig = await hosting();
            fail(rig);
            expect([rig.ports[0].closed, rig.servers[0].disposed]).toEqual([true, true]);
            expect(rig.notices).toEqual([OPENED, ["error", `${HOSTED_SERVER_LABEL} stopped: broken`], CLOSED]);
        });
    }

    test("shows the server world's errors in the Console, and only those", async () => {
        const {servers: [server], notices} = await hosting();
        server.logs("log", "a player joined");
        server.logs("error", "a system threw");
        expect(notices).toEqual([OPENED, ["error", `${HOSTED_SERVER_LABEL}: a system threw`]]);
    });

    test("hosts one game at a time, and a stop for an earlier one leaves the running one alone", async () => {
        const rig = await hosting();
        await rig.asks({...START, launch: SECOND_LAUNCH});
        expect(rig.worker.answers.at(-1)).toEqual(hostedGameMessage({kind: "failed", launch: SECOND_LAUNCH, reason: ALREADY_HOSTING}));
        await rig.asks({kind: "stop", launch: SECOND_LAUNCH});
        expect([rig.ports.length, rig.ports[0].closed]).toEqual([1, false]);
    });

    test("gets the reason when the port can't be opened, and may try again", async () => {
        let attempts = 0;
        const rig = new Rig(async () => {
            attempts++;
            throw new Error("port 7790 is already in use");
        });
        for (const launch of [FIRST_LAUNCH, SECOND_LAUNCH]) {
            await rig.asks({...START, launch});
            expect(rig.worker.answers.at(-1)).toEqual(hostedGameMessage({kind: "failed", launch, reason: "port 7790 is already in use"}));
        }
        expect([attempts, rig.notices]).toEqual([2, []]);
    });

    test("hosts only between the editor's own Play and Stop, whatever the game's world says", async () => {
        const rig = await hosting();
        rig.hosting.follow(STOP);
        rig.worker.says({...PLAY_STOPPED, event: {...PLAY_STOPPED.event, mode: "play"}});
        await rig.asks({...START, launch: SECOND_LAUNCH});
        expect(rig.worker.answers.at(-1)).toEqual(hostedGameMessage({kind: "failed", launch: SECOND_LAUNCH, reason: HOSTING_OUTSIDE_PLAY}));
        expect(rig.ports.length).toBe(1);
    });

    test("closes a port that opens after Play stopped", async () => {
        const port = new Port();
        let opens: (port: OpenedPort) => void = () => undefined;
        const rig = new Rig(() => new Promise(done => opens = done));
        await rig.asks(START);
        rig.worker.says(PLAY_STOPPED);
        opens(port);
        await nextTask();
        expect([port.closed, rig.notices, rig.worker.answers[0].kind]).toEqual([true, [], "failed"]);
    });
});

describe("a page that may open no port", () => {
    test("doesn't offer hosting, and refuses a game that asks anyway without starting a world", async () => {
        const rig = new Rig(undefined, false);
        await rig.asks({kind: "askCanHost"});
        expect(rig.worker.answers).toEqual([]);
        await rig.asks(START);
        expect(rig.worker.answers).toEqual([hostedGameMessage({kind: "failed", launch: FIRST_LAUNCH, reason: HOSTING_REFUSED})]);
        expect(rig.servers).toEqual([]);
    });

    test("is told apart from one that may, which says so when asked", async () => {
        const rig = new Rig();
        await rig.asks({kind: "askCanHost"});
        expect(rig.worker.answers).toEqual([hostedGameMessage({kind: "canHost"})]);
    });
});
