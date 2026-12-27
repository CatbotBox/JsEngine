import {App} from "../../engine/core";
import type {World} from "../../engine/core";
import {errorText} from "../../engine/debugging/errorText";
import type {RunningLocalGameServer} from "../../engine/network";
import type {Platform} from "../../engine/platform";
import {startGameServer} from "./gameServer";
import {isHostedGameServerRequest} from "./hostedGameServerMessages";
import type {HostedGameServerReport, HostedGameServerRequest} from "./hostedGameServerMessages";

export interface HostedGameServerOptions {
    readonly lanAddresses: () => readonly string[];
}

export type HostedGameServerStart = (world: World, directory: string) => Promise<unknown>;

interface ParentPort {
    postMessage(message: HostedGameServerReport): void;
    on(event: "message", listener: (event: {readonly data: unknown}) => void): void;
}

const STOPPED_EXIT_CODE = 0;
const CRASHED_EXIT_CODE = 1;
const CLOSE_FRAMES_SENT_MS = 100;

function parentPort(): ParentPort {
    const {parentPort: port} = process as unknown as {readonly parentPort?: ParentPort};
    if (port === undefined) throw new Error("a hosted game server is started by the window of its game");
    return port;
}

class HostedGameServer {
    private running: RunningLocalGameServer | undefined;
    private stopping = false;

    public constructor(private readonly parent: ParentPort, private readonly platform: Platform, private readonly options: HostedGameServerOptions, private readonly start: HostedGameServerStart) {
    }

    public receive(request: HostedGameServerRequest): void {
        if (request.kind === "stop") this.stop();
        else void this.listen(request.port, request.directory);
    }

    private async listen(port: number, directory: string): Promise<void> {
        const world = new App({platform: this.platform}).createWorld();
        try {
            this.running = await startGameServer(world, port, started => this.start(started, directory));
        } catch (error) {
            this.parent.postMessage({kind: "failed", reason: errorText(error)});
            return;
        }
        world.onStopped.add(() => {
            if (!this.stopping) process.exit(CRASHED_EXIT_CODE);
        });
        this.parent.postMessage({kind: "listening", port: this.running.port, lanAddresses: this.options.lanAddresses()});
    }

    private stop(): void {
        this.stopping = true;
        this.running?.stop();
        setTimeout(() => process.exit(STOPPED_EXIT_CODE), CLOSE_FRAMES_SENT_MS);
    }
}

export function runHostedGameServer(platform: Platform, options: HostedGameServerOptions, start: HostedGameServerStart): void {
    const parent = parentPort();
    const server = new HostedGameServer(parent, platform, options, start);
    parent.on("message", ({data}) => {
        if (isHostedGameServerRequest(data)) server.receive(data);
    });
}
