import {App} from "../../engine/core";
import type {World} from "../../engine/core";
import {startServedWorld} from "../../engine/network";
import type {NetworkServerTransport, RunningLocalGameServer, ServedWorldStart} from "../../engine/network";
import {hasFeature} from "../../engine/platform";
import type {Platform} from "../../engine/platform";
import {SavedWorld} from "../../engine/savedWorlds";
import {BunWebSocketServerTransport} from "./bunWebSocketServerTransport";
import {NodeWebSocketServerTransport} from "./nodeWebSocketServerTransport";
import {exitWhenNotOpened, keepWorldInFolder, SAVED_WORLD_VARIABLE, startWithSavedWorld, stopAfterSaving} from "./savedGameServer";
import type {WebSocketServerLimits} from "./webSocketServerLimits";

export interface GameServerOptions {
    readonly defaultPort: number;
}

export interface WebSocketListenOptions extends WebSocketServerLimits {
    readonly hostname?: string;
}

const PORT_FLAG = "--port";
const PORT_ASSIGNMENT_PREFIX = "--port=";
const MAX_PORT = 65535;
const ALLOWED_ORIGINS_VARIABLE = "JSENGINE_ALLOWED_ORIGINS";
const ORIGIN_SEPARATOR = ",";
const LOOPBACK_HOSTNAMES: readonly string[] = ["127.0.0.1", "::1", "localhost"];
const FIRST_USER_ARGUMENT_INDEX = 2;
const NEXT_ARGUMENT_OFFSET = 1;

export function allowedOriginsIn(textOrNone: string | undefined): readonly string[] | undefined {
    const origins = (textOrNone ?? "").split(ORIGIN_SEPARATOR).map(origin => origin.trim().toLowerCase()).filter(origin => origin.length > 0);
    return origins.length === 0 ? undefined : origins;
}

export function allowedOrigins(fromHostOrNone: readonly string[] | undefined): readonly string[] | undefined {
    const combined = [...fromHostOrNone ?? [], ...allowedOriginsIn(process.env[ALLOWED_ORIGINS_VARIABLE]) ?? []].map(origin => origin.trim().toLowerCase()).filter(origin => origin.length > 0);
    return combined.length === 0 ? undefined : combined;
}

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

export async function webSocketServerTransport(port: number, options: WebSocketListenOptions): Promise<NetworkServerTransport> {
    return hasFeature("bun") ? new BunWebSocketServerTransport(options) : await NodeWebSocketServerTransport.bind(port, options);
}

export function reachableFromOutside(hostnameOrNoneForAll: string | undefined): boolean {
    return hostnameOrNoneForAll === undefined || !LOOPBACK_HOSTNAMES.includes(hostnameOrNoneForAll);
}

export function startGameServer(world: World, port: number, start: ServedWorldStart, hostnameOrNoneForAll?: string, allowedOriginsFromHostOrNone?: readonly string[]): Promise<RunningLocalGameServer> {
    return startServedWorld(world, port, start, ({maxMessageBytes}) => webSocketServerTransport(port, {maxMessageBytes, hostname: hostnameOrNoneForAll, allowedOriginsOrNoneForAll: allowedOrigins(allowedOriginsFromHostOrNone), warnWithoutClientAddress: reachableFromOutside(hostnameOrNoneForAll)}));
}

export async function runGameServer(platform: Platform, name: string, options: GameServerOptions, start: ServedWorldStart): Promise<void> {
    const port = portFromArguments(process.argv, options.defaultPort);
    const world = new App({platform}).createWorld();
    keepWorldInFolder(world, process.env[SAVED_WORLD_VARIABLE]);
    const server = await startGameServer(world, port, started => startWithSavedWorld(started, start)).catch(exitWhenNotOpened);
    console.log(`${name} server listening on port ${server.port}`);
    const savedWorld = world.resources.tryGet(SavedWorld);
    if (savedWorld === undefined) platform.onExit(() => server.stop());
    else stopAfterSaving(server, savedWorld);
}
