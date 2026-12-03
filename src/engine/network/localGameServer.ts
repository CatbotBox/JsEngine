import {Resource} from "../core/resource";
import type {LocalGameServerLauncher, RunningLocalGameServer} from "./localGameServerLauncher";

export const LocalGameServerState = {
    Stopped: "stopped",
    Starting: "starting",
    Running: "running",
    Failed: "failed",
} as const;

export type LocalGameServerState = typeof LocalGameServerState[keyof typeof LocalGameServerState];

export const NO_LOCAL_SERVER_PORT = 0;

const NO_FAILURE = "";
const NO_ADDRESSES: readonly string[] = [];

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export class LocalGameServer extends Resource {
    private _state: LocalGameServerState = LocalGameServerState.Stopped;
    private _port = NO_LOCAL_SERVER_PORT;
    private _failure = NO_FAILURE;
    private _lanAddresses: readonly string[] = NO_ADDRESSES;
    private running: RunningLocalGameServer | undefined;
    private launches = 0;

    public constructor(private readonly launcher: LocalGameServerLauncher, public readonly defaultPort: number) {
        super();
    }

    public get state(): LocalGameServerState {
        return this._state;
    }

    public get port(): number {
        return this._port;
    }

    public get failure(): string {
        return this._failure;
    }

    public get lanAddresses(): readonly string[] {
        return this._lanAddresses;
    }

    public get unavailableReason(): string | undefined {
        return this.launcher.unavailableReason;
    }

    public start(port: number = this.defaultPort): void {
        if (this._state === LocalGameServerState.Starting || this._state === LocalGameServerState.Running) {
            throw new Error(`LocalGameServer.start(${port}): the server is ${this._state}; stop it first`);
        }
        const launch = ++this.launches;
        this._failure = NO_FAILURE;
        const reason = this.launcher.unavailableReason;
        if (reason !== undefined) {
            this.fail(reason);
            return;
        }
        this._state = LocalGameServerState.Starting;
        this.launcher.launch(port).then(server => this.started(launch, server), error => this.failed(launch, error));
    }

    public stop(): void {
        this.launches++;
        this.running?.stop();
        this.running = undefined;
        this._state = LocalGameServerState.Stopped;
        this._port = NO_LOCAL_SERVER_PORT;
        this._lanAddresses = NO_ADDRESSES;
        this._failure = NO_FAILURE;
    }

    private started(launch: number, server: RunningLocalGameServer): void {
        if (launch !== this.launches) {
            server.stop();
            return;
        }
        this.running = server;
        this._port = server.port;
        this._lanAddresses = this.launcher.lanAddresses();
        this._state = LocalGameServerState.Running;
    }

    private failed(launch: number, error: unknown): void {
        if (launch === this.launches) this.fail(describeError(error));
    }

    private fail(reason: string): void {
        this._state = LocalGameServerState.Failed;
        this._failure = reason;
    }
}
