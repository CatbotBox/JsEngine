import type {World} from "../../engine/core/world";
import {joinServer} from "../../engine/network/joinServer";
import {NetworkClient} from "../../engine/network/networkClient";
import {WebSocketClientTransport} from "../../engine/network/webSocketClientTransport";
import type {NetworkClientTransport} from "../../engine/network/networkTransport";

const JOIN_FLAG = "--join";
const JOIN_ASSIGNMENT_PREFIX = "--join=";
const FIRST_USER_ARGUMENT_INDEX = 2;
const NEXT_ARGUMENT_OFFSET = 1;
const MISSING_URL = "";

export function joinUrlFromArguments(args: readonly string[]): string | undefined {
    let url: string | undefined;
    for (let i = FIRST_USER_ARGUMENT_INDEX; i < args.length; i++) {
        const argument = args[i];
        if (argument === JOIN_FLAG) {
            i += NEXT_ARGUMENT_OFFSET;
            url = args[i] ?? MISSING_URL;
        } else if (argument.startsWith(JOIN_ASSIGNMENT_PREFIX)) {
            url = argument.slice(JOIN_ASSIGNMENT_PREFIX.length);
        }
    }
    return url;
}

export function installNetworkClient(world: World, args: readonly string[] = process.argv, transport: NetworkClientTransport = new WebSocketClientTransport(WebSocket)): NetworkClient {
    const client = world.resources.insert(new NetworkClient(transport, world.platform.now));
    const url = joinUrlFromArguments(args);
    if (url !== undefined) joinServer(client, url, problem => console.error(problem));
    return client;
}
