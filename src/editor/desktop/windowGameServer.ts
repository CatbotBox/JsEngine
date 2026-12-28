import type {StartedGameServer} from "../../engine/network/gameServerRoutes";
import {HostedServerReach, isHostedGameServerReport} from "../../hosts/server";
import type {HostedGameServerRequest} from "../../hosts/server";

export interface GameServerProcess {
    send(request: HostedGameServerRequest): void;
    kill(): void;
    onReport(listener: (report: unknown) => void): void;
    onExit(listener: () => void): void;
}

export interface WindowGameServerOptions {
    readonly dataDirectory: string;
    readonly startProcess: () => GameServerProcess;
    readonly stopGraceMs?: number;
}

export const GAME_SERVER_STOP_GRACE_MS = 1500;
export const GAME_SERVER_ENDED_STARTING = "the server ended while it started";
export const GAME_SERVER_START_REPLACED = "the server was stopped before it had started";

const FIRST_SERVER_ID = 1;

class OwnedProcess {
    public readonly exited: Promise<void>;
    private killTimer: ReturnType<typeof setTimeout> | undefined;

    public constructor(public readonly id: number, private readonly process: GameServerProcess, private readonly stopGraceMs: number) {
        this.exited = new Promise(resolve => process.onExit(() => {
            clearTimeout(this.killTimer);
            resolve();
        }));
    }

    public listen(port: number, directory: string): Promise<StartedGameServer> {
        return new Promise((resolve, reject) => {
            let failure = GAME_SERVER_ENDED_STARTING;
            this.process.onReport(report => {
                if (!isHostedGameServerReport(report)) return;
                if (report.kind === "listening") {
                    resolve({id: this.id, port: report.port, lanAddresses: report.lanAddresses});
                    return;
                }
                failure = report.reason;
                this.process.kill();
            });
            void this.exited.then(() => reject(new Error(failure)));
            this.process.send({kind: "start", port, directory, reach: HostedServerReach.LocalNetwork});
        });
    }

    public stop(): Promise<void> {
        if (this.killTimer === undefined) {
            this.process.send({kind: "stop"});
            this.killTimer = setTimeout(() => this.process.kill(), this.stopGraceMs);
        }
        return this.exited;
    }
}

export class WindowGameServer {
    private owned: OwnedProcess | undefined;
    private requests = 0;
    private nextId = FIRST_SERVER_ID;

    public constructor(private readonly options: WindowGameServerOptions) {
    }

    public get isRunning(): boolean {
        return this.owned !== undefined;
    }

    public async start(port: number): Promise<StartedGameServer> {
        const request = ++this.requests;
        await this.owned?.stop();
        if (request !== this.requests) throw new Error(GAME_SERVER_START_REPLACED);
        const owned = new OwnedProcess(this.nextId++, this.options.startProcess(), this.options.stopGraceMs ?? GAME_SERVER_STOP_GRACE_MS);
        this.owned = owned;
        void owned.exited.then(() => {
            if (this.owned === owned) this.owned = undefined;
        });
        return await owned.listen(port, this.options.dataDirectory);
    }

    public async stop(): Promise<void> {
        this.requests++;
        await this.owned?.stop();
    }

    public async stopServer(id: number): Promise<void> {
        if (this.owned?.id === id) await this.stop();
    }
}
