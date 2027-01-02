import {App} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {NetworkServer, NetworkStats} from "../../src/engine/network";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {startGameServer} from "../../src/hosts/server";
import {nodePlatform} from "../../src/hosts/terminal";
import {onRequest, tellParent} from "./loadMessages";
import type {LoadScenario} from "./loadScenario";
import {loadWorldFiles, startLoadWorld} from "./loadWorld";
import {TickTimes} from "./tickTimes";

const LOOPBACK_HOSTNAME = "127.0.0.1";
const ANY_FREE_PORT = 0;
const MICROSECONDS_PER_MS = 1000;
const STOPPED_EXIT_CODE = 0;

interface Inputs {
    readonly received: number;
    readonly late: number;
}

function processorMs(): number {
    const {user, system} = process.cpuUsage();
    return (user + system) / MICROSECONDS_PER_MS;
}

function inputsOf(server: NetworkServer): Inputs {
    return {received: server.connections.reduce((sum, {inputs}) => sum + inputs.receivedInputCount, 0), late: server.lateInputCount};
}

class LoadServer {
    private readonly world: World = new App({platform: {...nodePlatform(), files: new MemoryPlatform({files: loadWorldFiles()}).files}}).createWorld();
    private measuredFromMs = 0;
    private processorFromMs = 0;
    private inputsFrom: Inputs = {received: 0, late: 0};

    public async start(scenario: LoadScenario): Promise<void> {
        this.world.onStopped.add(({error}) => {
            if (error !== undefined) console.error("the server's world stopped", error);
        });
        const {port} = await startGameServer(this.world, ANY_FREE_PORT, async world => startLoadWorld(world, scenario), LOOPBACK_HOSTNAME);
        tellParent({kind: "listening", port});
    }

    public measure(): void {
        this.world.resources.getOrCreate(TickTimes).clear();
        this.measuredFromMs = performance.now();
        this.processorFromMs = processorMs();
        this.inputsFrom = inputsOf(this.world.resources.get(NetworkServer));
    }

    public report(): void {
        const {resources} = this.world, server = resources.get(NetworkServer), times = resources.get(TickTimes), stats = resources.get(NetworkStats), inputs = inputsOf(server);
        tellParent({
            kind: "serverReport",
            measuredMs: performance.now() - this.measuredFromMs,
            tickDurationsMs: times.durationsMs,
            tickStartedAtMs: times.startedAtMs,
            cpuMs: processorMs() - this.processorFromMs,
            residentBytes: process.memoryUsage.rss(),
            connections: server.connectionCount,
            ghosts: stats.ghostCount,
            deferredGhosts: stats.deferredGhostCount,
            inputs: inputs.received - this.inputsFrom.received,
            lateInputs: inputs.late - this.inputsFrom.late,
        });
    }
}

const loadServer = new LoadServer();

onRequest(request => {
    if (request.kind === "startServer") void loadServer.start(request.scenario);
    if (request.kind === "measure") loadServer.measure();
    if (request.kind === "report") loadServer.report();
});
process.on("SIGTERM", () => process.exit(STOPPED_EXIT_CODE));
