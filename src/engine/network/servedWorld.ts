import {createSystems} from "../core/createSystems";
import {NetworkRoles} from "../core/networkRoles";
import type {World} from "../core/world";
import type {RunningLocalGameServer} from "./localGameServerLauncher";
import type {NetworkLinkSettings} from "./networkLink";
import {NetworkServer} from "./networkServer";
import {clientReceiveLimitsOf, networkLinkSettingsOf} from "./networkSettings";
import {NETWORK_SYSTEMS} from "./networkSystems";
import type {NetworkServerTransport} from "./networkTransport";

export type ServedWorldStart = (world: World) => Promise<unknown>;
export type ServerTransportFor = (settings: NetworkLinkSettings) => NetworkServerTransport | Promise<NetworkServerTransport>;

class ServedWorld implements RunningLocalGameServer {
    private stopped = false;

    public constructor(private readonly world: World, private readonly server: NetworkServer, public readonly port: number) {
        world.onStopped.add(() => {
            this.stopped = true;
        });
    }

    public stop(): void {
        this.server.close();
        if (!this.stopped) this.world.stop();
    }
}

export async function startServedWorld(world: World, port: number, start: ServedWorldStart, transportFor: ServerTransportFor): Promise<RunningLocalGameServer> {
    try {
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
        await start(world);
        const settings = networkLinkSettingsOf(world);
        const server = world.resources.getOrCreate(NetworkServer);
        const transport = await transportFor(settings);
        const listener = server.listen(transport, port, settings, world.platform.now, clientReceiveLimitsOf(world));
        world.startLoop();
        return new ServedWorld(world, server, listener.port);
    } catch (error) {
        world.stop();
        throw error;
    }
}
