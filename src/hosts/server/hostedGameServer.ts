import {App} from "../../engine/core";
import type {World} from "../../engine/core";
import {errorText} from "../../engine/debugging/errorText";
import {MS_PER_SECOND} from "../../engine/math";
import {NetworkServer} from "../../engine/network";
import type {RunningLocalGameServer} from "../../engine/network";
import {timerFrameScheduler} from "../../engine/platform";
import type {Platform, PlatformMatchHost} from "../../engine/platform";
import {SavedWorld} from "../../engine/savedWorlds";
import {startGameServer} from "./gameServer";
import {GzipPartFiles} from "./gzipPartFiles";
import {HostedServerReach, isHostedGameServerRequest} from "./hostedGameServerMessages";
import type {HostedGameServerReport, HostedGameServerRequest, HostedGameServerSignOfLife, HostedGameServerStartRequest, HostedGameServerTeamScore, LastingWorldHealth} from "./hostedGameServerMessages";
import {hostedGameServerParentOf} from "./hostedGameServerParent";
import {serverOnlyFolderOf, ServerOnlyFiles} from "./serverOnlyFiles";
import type {HostedGameServerParent, StartedProcess} from "./hostedGameServerParent";
import {keepWorldInFolder, saveAndStop, startWithSavedWorld} from "./savedGameServer";
import {ServerLoad} from "./serverLoad";

export interface HostedGameServerOptions {
    readonly lanAddresses: () => readonly string[];
}

export type HostedGameServerStart = (world: World, directory: string) => Promise<unknown>;

interface WatchingParent extends HostedGameServerParent {
    report(report: HostedGameServerReport | HostedGameServerSignOfLife | HostedGameServerTeamScore): void;
}

interface RunningWorld {
    readonly world: World;
    readonly server: RunningLocalGameServer;
}

const STOPPED_EXIT_CODE = 0;
const SCRIPT_ARGUMENT = 1;
const CRASHED_EXIT_CODE = 1;
const LOOPBACK_HOSTNAME = "127.0.0.1";
const INTERRUPT_SIGNAL = "SIGINT";
const NO_PAGES: readonly string[] = [];
const NO_ADDRESSES: readonly string[] = [];

function leaveInterruptToParent(): void {
}

class HostedGameServer {
    private running: RunningWorld | undefined;
    private load: ServerLoad | undefined;
    private stopping: Promise<never> | undefined;
    private isStopping = false;

    public constructor(private readonly parent: WatchingParent, private readonly platform: Platform, private readonly options: HostedGameServerOptions, private readonly start: HostedGameServerStart) {
        platform.holdQuitUntil?.(() => this.stop());
    }

    public receive(request: HostedGameServerRequest): void {
        switch (request.kind) {
            case "stop":
                void this.stop();
                return;
            case "announceRestart":
                this.running?.world.resources.tryGet(NetworkServer)?.announceRestart(request.seconds);
                return;
            case "signOfLife":
                this.parent.report({kind: "alive", residentBytes: process.memoryUsage.rss(), worldOrNone: this.health()});
                return;
            case "start":
                void this.listen(request);
        }
    }

    private async listen({port, directory, reach, savedWorldFolderOrNone: savedWorldFolder}: HostedGameServerStartRequest): Promise<void> {
        const isLoopbackOnly = reach === HostedServerReach.ThisComputer, isLasting = savedWorldFolder !== undefined;
        const script = process.argv[SCRIPT_ARGUMENT];
        const files = script === undefined ? this.platform.files : new ServerOnlyFiles(this.platform.files, directory, serverOnlyFolderOf(script)), platform = {...this.platform, files};
        const world = isLasting ? this.measuredWorld(platform) : new App({platform}).createWorld();
        keepWorldInFolder(world, savedWorldFolder);
        if (isLasting) process.on(INTERRUPT_SIGNAL, leaveInterruptToParent);
        try {
            const server = await startGameServer(world, port, started => isLasting ? startWithSavedWorld(started, each => this.start(each, directory)) : this.start(started, directory), isLoopbackOnly ? LOOPBACK_HOSTNAME : undefined, isLasting ? NO_PAGES : undefined);
            this.running = {world, server};
        } catch (error) {
            this.parent.report({kind: "failed", reason: errorText(error)});
            return;
        }
        world.onStopped.add(() => {
            if (!this.isStopping) process.exit(CRASHED_EXIT_CODE);
        });
        this.parent.report({kind: "listening", port: this.running.server.port, lanAddresses: isLoopbackOnly ? NO_ADDRESSES : this.options.lanAddresses()});
    }

    private measuredWorld(platform: Platform): World {
        const {now, frameScheduler} = platform;
        const load = this.load = new ServerLoad({now, tickCount: () => world.time.tickCount, wantedTicksPerSecond: () => MS_PER_SECOND / world.loopTiming.tickDeltaMs});
        const world: World = new App({platform: {...platform, frameScheduler: load.measured(frameScheduler ?? timerFrameScheduler(now))}}).createWorld();
        return world;
    }

    private health(): LastingWorldHealth | undefined {
        const load = this.load, running = this.running;
        if (load === undefined || running === undefined) return undefined;
        const period = load.takePeriod(), saved = running.world.resources.tryGet(SavedWorld)?.status, players = running.world.resources.tryGet(NetworkServer)?.connectionCount ?? 0;
        if (load.isWarningDue(period)) {
            console.warn(`THE WORLD IS OVERLOADED: ${period.ticksPerSecond.toFixed(0)} ticks a second, ${period.tickMs.toFixed(1)} ms each, with ${players} players.`);
        }
        return {
            ...period,
            players,
            msSinceSavedOrNull: saved?.msSinceSaved ?? null,
            waitingRecords: saved?.waitingRecords ?? 0,
            saveFailureOrNull: saved?.failureOrNone ?? null,
            saveProblemOrNull: saved?.problemOrNone ?? null,
        };
    }

    private stop(): Promise<never> {
        return this.stopping ??= this.stopped();
    }

    private async stopped(): Promise<never> {
        this.isStopping = true;
        const isSaved = this.running === undefined || await saveAndStop(this.running.server, this.running.world.resources.tryGet(SavedWorld));
        process.exit(isSaved ? STOPPED_EXIT_CODE : CRASHED_EXIT_CODE);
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
