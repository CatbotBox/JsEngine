import {describe, expect, test} from "../../engine/testing/harness";
import type {HostedGameServerReport} from "./hostedGameServerMessages";
import {hostedGameServerParentOf, NO_PARENT_FAILURE} from "./hostedGameServerParent";
import type {StartedProcess, WindowParentPort} from "./hostedGameServerParent";

const REPORT: HostedGameServerReport = {kind: "failed", reason: "port 7790 is already in use"};
const REQUEST = {kind: "stop"};
const PARENT_GONE_EXIT_CODE = 0;

class FakeWindowPort implements WindowParentPort {
    public readonly reports: HostedGameServerReport[] = [];
    public deliver: (event: {readonly data: unknown}) => void = () => undefined;

    public postMessage(message: HostedGameServerReport): void {
        this.reports.push(message);
    }

    public on(_event: "message", listener: (event: {readonly data: unknown}) => void): void {
        this.deliver = listener;
    }
}

class FakeProcess implements StartedProcess {
    public readonly exits: number[] = [];
    private readonly listeners = new Map<string, (message?: unknown) => void>();

    public constructor(public readonly parentPort?: WindowParentPort) {
    }

    public on(event: string, listener: (message?: unknown) => void): void {
        this.listeners.set(event, listener);
    }

    public exit(code: number): void {
        this.exits.push(code);
    }

    public emit(event: string, message?: unknown): void {
        this.listeners.get(event)?.(message);
    }

    public listensTo(event: string): boolean {
        return this.listeners.has(event);
    }
}

class FakeChildProcess extends FakeProcess {
    public readonly reports: HostedGameServerReport[] = [];

    public send(message: HostedGameServerReport): void {
        this.reports.push(message);
    }
}

describe("the parent of a hosted game server", () => {
    test("is the window when the process has its port, even with a process channel", () => {
        const port = new FakeWindowPort(), started = new FakeChildProcess(port), parent = hostedGameServerParentOf(started), requests: unknown[] = [];
        parent.onRequest(request => requests.push(request));
        parent.report(REPORT);
        port.deliver({data: REQUEST});
        expect([requests, port.reports, started.reports]).toEqual([[REQUEST], [REPORT], []]);
        expect(started.listensTo("disconnect")).toBe(false);
    });

    test("is the process that started it otherwise, and the server ends with that one", () => {
        const started = new FakeChildProcess(), parent = hostedGameServerParentOf(started), requests: unknown[] = [];
        parent.onRequest(request => requests.push(request));
        parent.report(REPORT);
        started.emit("message", REQUEST);
        expect([requests, started.reports, started.exits]).toEqual([[REQUEST], [REPORT], []]);
        started.emit("disconnect");
        expect(started.exits).toEqual([PARENT_GONE_EXIT_CODE]);
    });

    test("is missing for a script started by hand", () => {
        expect(() => hostedGameServerParentOf(new FakeProcess())).toThrow(NO_PARENT_FAILURE);
    });
});
