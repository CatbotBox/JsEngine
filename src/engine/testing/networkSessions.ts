import {App, createSystems, EntityQuery, NetworkRoles} from "../core";
import type {World} from "../core";
import {NetworkClient} from "../network/networkClient";
import {NetworkConnection} from "../network/networkConnection";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "../network/networkLink";
import type {NetworkLinkSettings} from "../network/networkLink";
import {NetworkServer} from "../network/networkServer";
import {NetworkSettings} from "../network/networkSettings";
import {NETWORK_SYSTEMS} from "../network/networkSystems";
import {MemoryNetwork, memoryNetworkUrl} from "./memoryNetwork";
import {MemoryPlatform} from "./memoryPlatform";

export const NETWORK_SESSION_SEED = 20261130;
export const NETWORK_SESSION_STEP_MS = 10;

const ANY_FREE_PORT = 0;
const NEXT_TASK_DELAY_MS = 0;

export interface ServerSession {
    readonly world: World;
    readonly server: NetworkServer;
    readonly url: string;
}

export interface ClientSession {
    readonly world: World;
    readonly client: NetworkClient;
}

export class NetworkSessions {
    public readonly network = new MemoryNetwork({seed: NETWORK_SESSION_SEED});
    public readonly app: App;
    private readonly worlds: World[] = [];

    public constructor(files: Readonly<Record<string, string>> = {}) {
        this.app = new App({platform: new MemoryPlatform({files})});
    }

    public serverWorld(settings: NetworkLinkSettings = DEFAULT_NETWORK_LINK_SETTINGS): ServerSession {
        const world = this.app.createWorld();
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
        const server = world.resources.getOrCreate(NetworkServer);
        const listener = server.listen(this.network.serverTransport, ANY_FREE_PORT, settings, this.network.now);
        this.worlds.push(world);
        return {world, server, url: memoryNetworkUrl(listener.port)};
    }

    public clientWorld(settings?: NetworkLinkSettings, roles: NetworkRoles = NetworkRoles.Client): ClientSession {
        const world = this.app.createWorld();
        createSystems(world, NETWORK_SYSTEMS, roles);
        if (settings !== undefined) {
            const resource = world.resources.getOrCreate(NetworkSettings);
            resource.maxMessageBytes = settings.maxMessageBytes;
            resource.pingIntervalMs = settings.pingIntervalMs;
            resource.timeoutMs = settings.timeoutMs;
        }
        const client = world.resources.insert(new NetworkClient(this.network.clientTransport, this.network.now));
        this.worlds.push(world);
        return {world, client};
    }

    public run(ms: number): void {
        for (let elapsedMs = 0; elapsedMs < ms; elapsedMs += NETWORK_SESSION_STEP_MS) {
            this.network.advance(NETWORK_SESSION_STEP_MS);
            for (const world of this.worlds) world.step();
        }
    }

    public async runAndSettle(ms: number): Promise<void> {
        for (let elapsedMs = 0; elapsedMs < ms; elapsedMs += NETWORK_SESSION_STEP_MS) {
            this.run(NETWORK_SESSION_STEP_MS);
            await nextTask();
        }
    }
}

export function nextTask(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, NEXT_TASK_DELAY_MS));
}

export function connectionIdsIn(world: World): number[] {
    const ids: number[] = [];
    const query = new EntityQuery(world, [NetworkConnection]);
    query.stream({read: {connection: NetworkConnection}}).forEach(row => ids.push(row.connection.id));
    query.dispose();
    return ids.sort((a, b) => a - b);
}
