import {App, createSystems, NetworkRoles} from "../../engine/core";
import type {World} from "../../engine/core";
import {NETWORK_SYSTEMS, NetworkServer, networkLinkSettingsOf} from "../../engine/network";
import type {NetworkServerTransport, RunningLocalGameServer} from "../../engine/network";
import {hasFeature} from "../../engine/platform";
import type {Platform} from "../../engine/platform";
import {BunWebSocketServerTransport} from "./bunWebSocketServerTransport";
import {NodeWebSocketServerTransport} from "./nodeWebSocketServerTransport";
import type {WebSocketServerLimits} from "./webSocketServerLimits";

export interface GameServerOptions {
    readonly defaultPort: number;
}

export type GameServerStart = (world: World) => Promise<unknown>;

const PORT_FLAG = "--port";
const PORT_ASSIGNMENT_PREFIX = "--port=";
const MAX_PORT = 65535;
const FIRST_USER_ARGUMENT_INDEX = 2;
const NEXT_ARGUMENT_OFFSET = 1;

function parsePort(text: string | undefined): number {
    const port = text === undefined || text.trim() === "" ? Number.NaN : Number(text);
    if (!Number.isInteger(port) || port < 0 || port > MAX_PORT) {
        throw new Error(`${PORT_FLAG} expects a port from 0 (any free port) to ${MAX_PORT}, got ${text === undefined ? "nothing" : `"${text}"`}`);
    }
    return port;
}

export function portFromArguments(args: readonly string[], defaultPort: number): number {
    let port = defaultPort;
    for (let i = FIRST_USER_ARGUMENT_INDEX; i < args.length; i++) {
        const argument = args[i];
        if (argument === PORT_FLAG) {
            i += NEXT_ARGUMENT_OFFSET;
            port = parsePort(args[i]);
        } else if (argument.startsWith(PORT_ASSIGNMENT_PREFIX)) {
            port = parsePort(argument.slice(PORT_ASSIGNMENT_PREFIX.length));
        }
    }
    return port;
}

class StartedGameServer implements RunningLocalGameServer {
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

async function serverTransportFor(port: number, limits: WebSocketServerLimits): Promise<NetworkServerTransport> {
    return hasFeature("bun") ? new BunWebSocketServerTransport(limits) : await NodeWebSocketServerTransport.bind(port, limits);
}

export async function startGameServer(world: World, port: number, start: GameServerStart): Promise<RunningLocalGameServer> {
    try {
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
        await start(world);
        const settings = networkLinkSettingsOf(world);
        const server = world.resources.getOrCreate(NetworkServer);
        const transport = await serverTransportFor(port, {maxMessageBytes: settings.maxMessageBytes});
        const listener = server.listen(transport, port, settings, world.platform.now);
        world.startLoop();
        return new StartedGameServer(world, server, listener.port);
    } catch (error) {
        world.stop();
        throw error;
    }
}

export async function runGameServer(platform: Platform, name: string, options: GameServerOptions, start: GameServerStart): Promise<void> {
    const port = portFromArguments(process.argv, options.defaultPort);
    const world = new App({platform}).createWorld();
    const server = await startGameServer(world, port, start);
    console.log(`${name} server listening on port ${server.port}`);
    platform.onExit(() => server.stop());
}
