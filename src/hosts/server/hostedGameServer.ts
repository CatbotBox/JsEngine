import {App} from "../../engine/core";
import type {World} from "../../engine/core";
import {errorText} from "../../engine/debugging/errorText";
import type {RunningLocalGameServer} from "../../engine/network";
import type {Platform, PlatformMatchHost} from "../../engine/platform";
import {startGameServer} from "./gameServer";
import {GzipPartFiles} from "./gzipPartFiles";
import {HostedServerReach, isHostedGameServerRequest} from "./hostedGameServerMessages";
import type {HostedGameServerReport, HostedGameServerRequest, HostedGameServerSignOfLife, HostedGameServerStartRequest, HostedGameServerTeamScore} from "./hostedGameServerMessages";
import {hostedGameServerParentOf} from "./hostedGameServerParent";
import {serverOnlyFolderOf, ServerOnlyFiles} from "./serverOnlyFiles";
import type {HostedGameServerParent, StartedProcess} from "./hostedGameServerParent";

export interface HostedGameServerOptions {
    readonly lanAddresses: () => readonly string[];
}

export type HostedGameServerStart = (world: World, directory: string) => Promise<unknown>;

interface WatchingParent extends HostedGameServerParent {
    report(report: HostedGameServerReport | HostedGameServerSignOfLife | HostedGameServerTeamScore): void;
}

const STOPPED_EXIT_CODE = 0;
const SCRIPT_ARGUMENT = 1;
const CRASHED_EXIT_CODE = 1;
const CLOSE_FRAMES_SENT_MS = 100;
const LOOPBACK_HOSTNAME = "127.0.0.1";
const NO_ADDRESSES: readonly string[] = [];

class HostedGameServer {
    private running: RunningLocalGameServer | undefined;
    private stopping = false;

    public constructor(private readonly parent: WatchingParent, private readonly platform: Platform, private readonly options: HostedGameServerOptions, private readonly start: HostedGameServerStart) {
    }

    public receive(request: HostedGameServerRequest): void {
        switch (request.kind) {
            case "stop":
                this.stop();
                return;
            case "signOfLife":
                this.parent.report({kind: "alive", residentBytes: process.memoryUsage.rss()});
                return;
            case "start":
                void this.listen(request);
        }
    }

    private async listen({port, directory, reach}: HostedGameServerStartRequest): Promise<void> {
        const isLoopbackOnly = reach === HostedServerReach.ThisComputer;
        const script = process.argv[SCRIPT_ARGUMENT];
        const files = script === undefined ? this.platform.files : new ServerOnlyFiles(this.platform.files, directory, serverOnlyFolderOf(script));
        const world = new App({platform: {...this.platform, files}}).createWorld();
        try {
            this.running = await startGameServer(world, port, started => this.start(started, directory), isLoopbackOnly ? LOOPBACK_HOSTNAME : undefined);
        } catch (error) {
            this.parent.report({kind: "failed", reason: errorText(error)});
            return;
        }
        world.onStopped.add(() => {
            if (!this.stopping) process.exit(CRASHED_EXIT_CODE);
        });
        this.parent.report({kind: "listening", port: this.running.port, lanAddresses: isLoopbackOnly ? NO_ADDRESSES : this.options.lanAddresses()});
    }

    private stop(): void {
        this.stopping = true;
        this.running?.stop();
        setTimeout(() => process.exit(STOPPED_EXIT_CODE), CLOSE_FRAMES_SENT_MS);
    }
}

export function runHostedGameServer(platform: Platform, options: HostedGameServerOptions, start: HostedGameServerStart): void {
    const parent: WatchingParent = hostedGameServerParentOf(process as unknown as StartedProcess);
    const matchHost: PlatformMatchHost = {reportTeamScore: ({group, board, score, details}) => parent.report({kind: "teamScore", group, board, score, details})};
    const server = new HostedGameServer(parent, {...platform, files: new GzipPartFiles(platform.files), matchHost}, options, start);
    parent.onRequest(request => {
        if (isHostedGameServerRequest(request)) server.receive(request);
    });
}
