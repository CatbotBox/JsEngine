import type {World} from "../../engine/core";
import {NetworkClient} from "../../engine/network/networkClient";
import {NetworkServer} from "../../engine/network/networkServer";
import {clientReceiveLimitsOf, networkLinkSettingsOf} from "../../engine/network/networkSettings";
import {NetworkStats} from "../../engine/network/networkStats";
import {NetworkServerSystem} from "../../engine/network/networkSystems";
import type {NetworkServerTransport} from "../../engine/network/networkTransport";
import {ServerGhosts} from "../../engine/network/serverGhosts";
import type {EditorNetworkStats} from "../editorProtocol";

export interface EditorNetworkServerHost {
    listen(): boolean;
    close(): void;
}

const ANY_PORT = 0;

export class EditorNetworkServer implements EditorNetworkServerHost {
    private server: NetworkServer | undefined;
    private setAsideClient: NetworkClient | undefined;

    public constructor(private readonly world: World, private readonly transport: NetworkServerTransport) {
    }

    public get isListening(): boolean {
        return this.server !== undefined;
    }

    public listen(): boolean {
        if (this.server !== undefined) return true;
        const world = this.world;
        if (world.tryGetSystem(NetworkServerSystem) === undefined) return false;
        const resources = world.resources;
        this.setAsideClient = resources.tryGet(NetworkClient);
        resources.remove(NetworkClient);
        this.forgetSessionState();
        const server = resources.insert(new NetworkServer());
        server.listen(this.transport, ANY_PORT, networkLinkSettingsOf(world), () => world.platform.now(), clientReceiveLimitsOf(world));
        this.server = server;
        return true;
    }

    public close(): void {
        const server = this.server;
        if (server === undefined) return;
        this.server = undefined;
        server.close();
        const resources = this.world.resources;
        if (resources.tryGet(NetworkServer) === server) resources.remove(NetworkServer);
        this.forgetSessionState();
        const client = this.setAsideClient;
        this.setAsideClient = undefined;
        if (client !== undefined) resources.insert(client);
    }

    private forgetSessionState(): void {
        const resources = this.world.resources;
        resources.remove(NetworkStats);
        resources.remove(ServerGhosts);
    }
}

export function editorNetworkStatsOf(world: World): EditorNetworkStats | null {
    const stats = world.resources.tryGet(NetworkStats);
    if (stats === undefined) return null;
    return {
        roundTripMs: stats.roundTripMs,
        bytesSentPerSecond: stats.bytesSentPerSecond,
        bytesReceivedPerSecond: stats.bytesReceivedPerSecond,
        lastSnapshotBytes: stats.lastSnapshotBytes,
        ghostCount: stats.ghostCount,
        deferredGhostCount: stats.deferredGhostCount,
        connectionCount: stats.connectionCount,
        inputMarginTicks: stats.inputMarginTicks,
        lateInputCount: stats.lateInputCount,
        earlyInputCount: stats.earlyInputCount,
        mispredictionCount: stats.mispredictionCount,
        resimulatedTickCount: stats.resimulatedTickCount,
        predictedSpawnMissCount: stats.predictedSpawnMissCount,
    };
}
