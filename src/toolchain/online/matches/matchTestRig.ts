import type {NetworkTransportConnection} from "../../../engine/network";
import type {HostedGameServerRequest} from "../../../hosts/server";
import type {MatchChild, MatchChildEnd, MatchChildListener, StartMatchChild} from "./matchChild";
import type {MatchClock} from "./matchClock";
import {WEBSOCKET_ABNORMAL_CLOSURE_CODE} from "./matchPlayers";
import type {MatchSocket} from "./matchPlayers";

interface Timer {
    readonly dueMs: number;
    readonly action: () => void;
}

const USUAL_MEMORY_BYTES = 120_000_000;

export const EXITED: MatchChildEnd = {exitCodeOrNull: 0, signalOrNull: null};
export const BROKE_DOWN: MatchChildEnd = {exitCodeOrNull: 1, signalOrNull: null};
export const KILLED: MatchChildEnd = {exitCodeOrNull: null, signalOrNull: "SIGKILL"};

export class ManualClock implements MatchClock {
    private readonly timers = new Set<Timer>();
    private nowMs = 0;

    public readonly now = (): number => this.nowMs;

    public after(delayMs: number, action: () => void): () => void {
        const timer = {dueMs: this.nowMs + delayMs, action};
        this.timers.add(timer);
        return () => this.timers.delete(timer);
    }

    public pass(ms: number): void {
        const endMs = this.nowMs + ms;
        for (let next = this.nextUntil(endMs); next !== undefined; next = this.nextUntil(endMs)) {
            this.timers.delete(next);
            this.nowMs = next.dueMs;
            next.action();
        }
        this.nowMs = endMs;
    }

    private nextUntil(endMs: number): Timer | undefined {
        return [...this.timers].filter(({dueMs}) => dueMs <= endMs).sort((a, b) => a.dueMs - b.dueMs)[0];
    }
}

export class FakeChild implements MatchChild {
    public readonly requests: HostedGameServerRequest[] = [];
    public kills = 0;
    public questions = 0;
    public residentBytesOrFrozen: number | undefined = USUAL_MEMORY_BYTES;
    public lastErrors: Promise<string> = Promise.resolve("");

    public constructor(public readonly script: string, private readonly listener: MatchChildListener) {
    }

    public send(request: HostedGameServerRequest): void {
        if (request.kind !== "signOfLife") {
            this.requests.push(request);
            return;
        }
        this.questions++;
        if (this.residentBytesOrFrozen !== undefined) this.showAlive(this.residentBytesOrFrozen);
    }

    public showAlive(residentBytes = USUAL_MEMORY_BYTES): void {
        this.report({kind: "alive", residentBytes});
    }

    public kill(): void {
        this.kills++;
    }

    public listen(port: number): void {
        this.report({kind: "listening", port, lanAddresses: []});
    }

    public report(report: unknown): void {
        this.listener.reported(report);
    }

    public printErrors(bytes: number): void {
        this.listener.wroteErrors(bytes);
    }

    public end(end: MatchChildEnd): void {
        this.listener.ended(end);
    }
}

export class FakeChildren {
    public readonly started: FakeChild[] = [];

    public readonly start: StartMatchChild = (script, listener) => {
        const child = new FakeChild(script, listener);
        this.started.push(child);
        return child;
    };
}

export class FakeMatchSocket implements MatchSocket {
    public binaryType = "blob";
    public readyState = 0;
    public bufferedAmount = 0;
    public onopen: MatchSocket["onopen"] = null;
    public onmessage: MatchSocket["onmessage"] = null;
    public onclose: MatchSocket["onclose"] = null;
    public onerror: MatchSocket["onerror"] = null;
    public readonly sent: number[][] = [];
    public readonly closeCodes: (number | undefined)[] = [];

    public constructor(public readonly port: number) {
    }

    public send(message: Uint8Array): void {
        this.sent.push([...message]);
    }

    public close(code?: number): void {
        this.closeCodes.push(code);
    }

    public open(): void {
        this.onopen?.({});
    }

    public deliver(data: unknown): void {
        this.onmessage?.({data});
    }

    public drop(): void {
        this.closeWith(WEBSOCKET_ABNORMAL_CLOSURE_CODE);
    }

    public closeWith(code: number): void {
        this.onclose?.({code, reason: ""});
    }
}

export class FakeBrowser implements NetworkTransportConnection {
    public readonly received: number[][] = [];
    public closes = 0;

    public send(message: Uint8Array): void {
        this.received.push([...message]);
    }

    public close(): void {
        this.closes++;
    }
}
