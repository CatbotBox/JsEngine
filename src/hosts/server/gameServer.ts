import {App, createSystems, NetworkRoles} from "../../engine/core";
import type {World} from "../../engine/core";
import {NETWORK_SYSTEMS, NetworkServer, networkLinkSettingsOf} from "../../engine/network";
import type {Platform} from "../../engine/platform";
import {BunWebSocketServerTransport} from "./bunWebSocketServerTransport";

export interface GameServerOptions {
    readonly defaultPort: number;
}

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

export async function runGameServer(platform: Platform, name: string, options: GameServerOptions, start: (world: World) => Promise<unknown>): Promise<void> {
    const port = portFromArguments(process.argv, options.defaultPort);
    const app = new App({platform});
    const world = app.createWorld();
    createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Server);
    await start(world);
    const settings = networkLinkSettingsOf(world);
    const server = world.resources.getOrCreate(NetworkServer);
    const listener = server.listen(new BunWebSocketServerTransport({maxMessageBytes: settings.maxMessageBytes}), port, settings, platform.now);
    console.log(`${name} server listening on port ${listener.port}`);
    platform.onExit(() => {
        server.close();
        if (app.worlds.includes(world)) world.stop();
    });
    world.startLoop();
}
