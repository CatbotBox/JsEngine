import {describe, expect, test} from "../../engine/testing/harness";
import {failureOf, nextTask, waitUntil} from "../../engine/testing/promises";
import {HostedServerReach} from "../../hosts/server";
import type {HostedGameServerReport, HostedGameServerRequest} from "../../hosts/server";
import {GAME_SERVER_ENDED_STARTING, GAME_SERVER_START_REPLACED, WindowGameServer} from "./windowGameServer";
import type {GameServerProcess} from "./windowGameServer";

const DATA = "/game/web/tanks";
const PORT = 7790;
const LAN_ADDRESSES: readonly string[] = ["192.168.1.20"];
const LONG_GRACE_MS = 60_000;
const SHORT_GRACE_MS = 5;
const STOP = {kind: "stop"} as const;

class FakeGameServerProcess implements GameServerProcess {
    public readonly requests: HostedGameServerRequest[] = [];
    public kills = 0;
    private readonly reportListeners: ((report: unknown) => void)[] = [];
    private readonly exitListeners: (() => void)[] = [];

    public send(request: HostedGameServerRequest): void {
        this.requests.push(request);
    }

    public kill(): void {
        this.kills++;
        this.exit();
    }

    public onReport(listener: (report: unknown) => void): void {
        this.reportListeners.push(listener);
    }

    public onExit(listener: () => void): void {
        this.exitListeners.push(listener);
    }

    public report(report: HostedGameServerReport): void {
        for (const listener of this.reportListeners) listener(report);
    }

    public exit(): void {
        for (const listener of this.exitListeners) listener();
    }
}

class Fixture {
    public readonly processes: FakeGameServerProcess[] = [];
    public readonly server: WindowGameServer;

    public constructor(stopGraceMs = LONG_GRACE_MS) {
        this.server = new WindowGameServer({dataDirectory: DATA, stopGraceMs, startProcess: () => {
            const process = new FakeGameServerProcess();
            this.processes.push(process);
            return process;
        }});
    }

    public get latest(): FakeGameServerProcess {
        return this.processes[this.processes.length - 1];
    }

    public async startListening(): Promise<number> {
        const starting = this.server.start(PORT);
        await nextTask();
        this.latest.report({kind: "listening", port: PORT, lanAddresses: LAN_ADDRESSES});
        return (await starting).id;
    }
}

describe("WindowGameServer", () => {
    test("starts no process until a start, then hands it the port, the game's own folder and the local network", async () => {
        const fixture = new Fixture();
        expect([fixture.processes.length, fixture.server.isRunning]).toEqual([0, false]);
        const starting = fixture.server.start(PORT);
        await nextTask();
        expect(fixture.latest.requests).toEqual([{kind: "start", port: PORT, directory: DATA, reach: HostedServerReach.LocalNetwork}]);
        fixture.latest.report({kind: "listening", port: PORT, lanAddresses: LAN_ADDRESSES});
        expect([await starting, fixture.server.isRunning]).toEqual([{id: 1, port: PORT, lanAddresses: LAN_ADDRESSES}, true]);
    });

    test("a server that can't start is ended, and its reason is the failure", async () => {
        const fixture = new Fixture(), starting = failureOf(fixture.server.start(PORT));
        await nextTask();
        fixture.latest.report({kind: "failed", reason: "port 7790 is already in use"});
        expect([await starting, fixture.latest.kills, fixture.server.isRunning]).toEqual(["port 7790 is already in use", 1, false]);
    });

    test("a server that ends while it starts is a failure, and the next start works", async () => {
        const fixture = new Fixture(), starting = failureOf(fixture.server.start(PORT));
        await nextTask();
        fixture.latest.exit();
        expect(await starting).toBe(GAME_SERVER_ENDED_STARTING);
        await fixture.startListening();
        expect([fixture.processes.length, fixture.server.isRunning]).toEqual([2, true]);
    });

    test("a crashed server is no longer running", async () => {
        const fixture = new Fixture();
        await fixture.startListening();
        fixture.latest.exit();
        await nextTask();
        expect(fixture.server.isRunning).toBe(false);
    });

    test("a stop asks first and is done when the process has ended", async () => {
        const fixture = new Fixture();
        await fixture.startListening();
        let stopped = false;
        const stopping = fixture.server.stop().then(() => stopped = true);
        await nextTask();
        expect([fixture.latest.requests[1], fixture.latest.kills, stopped]).toEqual([STOP, 0, false]);
        fixture.latest.exit();
        await stopping;
        expect([fixture.server.isRunning, fixture.latest.kills]).toEqual([false, 0]);
    });

    test("a server that doesn't answer a stop is killed after the grace, however often it was asked", async () => {
        const fixture = new Fixture(SHORT_GRACE_MS);
        await fixture.startListening();
        void fixture.server.stop();
        await fixture.server.stop();
        expect([fixture.latest.kills, fixture.latest.requests.filter(({kind}) => kind === "stop").length, fixture.server.isRunning]).toEqual([1, 1, false]);
    });

    test("a start replaces the running server only once that one has ended", async () => {
        const fixture = new Fixture();
        await fixture.startListening();
        const [first] = fixture.processes, second = fixture.server.start(PORT);
        await nextTask();
        expect([first.requests[1], fixture.processes.length]).toEqual([STOP, 1]);
        first.exit();
        expect(await waitUntil(() => fixture.processes.length === 2)).toBe(true);
        fixture.latest.report({kind: "listening", port: PORT, lanAddresses: LAN_ADDRESSES});
        expect((await second).id).toBe(2);
    });

    test("a stop during a replacement leaves no server", async () => {
        const fixture = new Fixture();
        await fixture.startListening();
        const replacing = failureOf(fixture.server.start(PORT)), stopping = fixture.server.stop();
        fixture.latest.exit();
        await stopping;
        expect([await replacing, fixture.processes.length, fixture.server.isRunning]).toEqual([GAME_SERVER_START_REPLACED, 1, false]);
    });

    test("a late stop for an earlier server leaves the current one alone", async () => {
        const fixture = new Fixture(), earlier = await fixture.startListening();
        fixture.latest.exit();
        await nextTask();
        const current = await fixture.startListening();
        await fixture.server.stopServer(earlier);
        expect([fixture.latest.requests.length, fixture.server.isRunning]).toEqual([1, true]);
        void fixture.server.stopServer(current);
        await nextTask();
        expect(fixture.latest.requests[1]).toEqual(STOP);
    });
});
